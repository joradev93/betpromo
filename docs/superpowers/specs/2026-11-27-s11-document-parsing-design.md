# S11 — Document parsing: design

Date: 2026-11-27 · Phase: S11 (`docs/phases/S11-documents.md`) · Status: draft for owner approval

## Intent

An operator can give the system their **own** promotions as a file instead of (or as well as) a
promotions page URL: PDF, DOCX, TXT, CSV or XLSX (spec stage 03, decision 5). Most operators keep
their lineup in a spreadsheet or a terms document internally; reading those gives them gap analysis
without a site to scan. The output is the same `ParsedPromotion` shape a scanned page produces, so
everything downstream (identity, comparison, compliance on the operator's own promotions) does not
care where a promotion came from (spec stage 08: "Same output shape, genuinely different extraction
work").

## Goals

- One entry point that takes a file's bytes and returns validated `ParsedPromotion`s.
- The format is detected from the content, not from the file extension alone.
- Spreadsheets (CSV, XLSX) are read by **code only**, with no model call (owner decision,
  2026-11-27, "Option A").
- Prose documents (PDF, DOCX, TXT) are turned into text and read by the existing S03 parser
  (`extractPromotions`, item mode, `ITEM_PASSES`), the same path as HTML.
- Every promotion keeps `raw_text`, and every `raw_text` line can be traced to its place in the
  file: a spreadsheet row, a PDF page and line, a TXT line, a DOCX paragraph.
- Every promotion passes the same validation as a scanned one. A document never bypasses it.
- Failures are loud and specific: a header row that cannot be found, a scanned image-only PDF,
  an encrypted or corrupt file. Never an empty result that looks like success.

## Non-goals (this phase)

- **Storage, upload endpoint, background job, progress screen.** None of the operator-side
  tables, the upload UI or the progress screen exist yet; they belong to S10d (onboarding, auth,
  capture UI). S11 delivers the reading library and its tests; S10d wires uploads into it and into
  the progress screen. (Agent's scope proposal, shown to the owner 2026-11-27 and not objected to.)
- **The mapping-correction screen.** S11 returns the detected mapping (the "preview") as data and
  accepts corrections as input. The screen is S10d.
- **OCR** of scanned PDFs or images inside documents.
- **Legacy binary formats** (`.xls`, `.doc`), ODS, Google Sheets links.
- **Model-based spreadsheet reading.** Rejected by the owner (Option B).
- **Logic answers for spreadsheet rows.** Code does not answer the four logic questions; see
  "Consequences of Option A".

## Anti-goals

- Guessing. A value the file does not state is left out (CLAUDE.md rule 2). A vertical, a
  currency or a header row that the file does not make clear is never guessed.
- A silent mis-mapping: a column mapped to the wrong field with no sign of it.
- A second validation path that is weaker than the scanned-page one.

## Constraints

- CLAUDE.md rules 2 (never infer), 3 (`raw_text` always), 4 (one offer, many components), 8
  (active verticals scope everything; MVP: `casino`, `live_casino`, `multi`), 9 (model ids in one
  place).
- `packages/domain` value kinds never coerce text into numbers: reading a cell into a value is the
  reader's job, and the result must pass `parsePromotion`.
- No network in unit, integration or corpus tests (AGENTS.md test policy).
- Ground truth for the document fixtures is written by a person (phase file "Stop if"; AGENTS.md
  rule 9). The agent builds the fixture structure only.

## Approaches considered

| | 1. New package `packages/documents` (chosen) | 2. Inside `packages/parser` | 3. Send PDFs to the model as files |
|---|---|---|---|
| Shape | Reads the file into text plus a source map, or into promotions (spreadsheets); calls `extractPromotions` for prose | Same code in the parser package | The model reads the PDF itself; no text extraction |
| For | Parser stays small; heavy file libraries stay out of it | One package fewer | Least code |
| Against | One more package | S08's parser version is a hash of the parser sources: every document-reader change would change it and re-parse every stored page. Heavy dependencies in the parser | The gate's raw_text check needs the text the model read; without our own text it cannot run. Rejected |

For spreadsheets the owner chose code-only mapping (Option A) over turning rows into text lines for
the model (Option B), knowing that code cannot answer the logic questions.

## Design

### Package and dependencies

New workspace package `@betpromo/documents` (`packages/documents`). Dependencies (owner OK,
2026-11-27):

| Library | Used for |
|---|---|
| `exceljs` | XLSX workbooks |
| `csv-parse` | CSV (quoted cells, delimiters inside quotes) |
| `mammoth` | DOCX text, paragraph by paragraph |
| `unpdf` | PDF text, page by page (wraps Mozilla pdf.js, runs in Node) |

It depends on `@betpromo/domain` and `@betpromo/parser`. The parser does not depend on it.

### Entry point

```ts
readDocument(file: { bytes: Uint8Array; filename: string }, options: {
  verticals: ReadonlySet<Vertical>;      // the operator's active verticals
  capturedAt: string;                    // YYYY-MM-DD, upload date (injected, never Date.now())
  client?: ModelClient;                  // needed for prose formats only
  mapping?: MappingOverride;             // the user's corrections to a spreadsheet mapping
}): Promise<DocumentResult>
```

`DocumentResult` is one of:

- `{ status: 'read', format, promotions: DocumentPromotion[], report }` where
  `DocumentPromotion = { promotion: ParsedPromotion; sources: SourceLocation[] }`, and for
  spreadsheets `report.mappings` holds the detected mapping of every sheet (the preview).
- `{ status: 'failed', format?, reason }` with a message a user can act on. A read that gives
  zero promotions is `failed` too, with the reason (every promotion is for products that are not
  active; no promotion could be read, with the first rejected line; no rows below the header; no
  promotions found in the document), and keeps its report.

`SourceLocation`, every number 1-based, as fine as the format gives:

- spreadsheets: `{ row, sheet? }`, the row number as the file shows it;
- PDF: `{ page, line }`, the line within the page, counting that page's non-empty lines;
- TXT: `{ line }`, the line in the file, counting every line (blank ones too);
- DOCX: `{ paragraph }`.

The `ParsedPromotion` itself is unchanged, so promotions from files are indistinguishable in shape
from scanned ones; the location travels next to it.

**Preview and corrections** (agent's call, from the builder check). Onboarding reads uploads as
background jobs, so the user must be able to see and fix a mapping before the read, and after a
failed read:

- `previewDocument(file, mapping?)` (spreadsheets only, no model; `mapping` is applied as
  `readDocument` applies it) returns per sheet: the first
  rows of the grid, the detected header row and the other candidate rows, each column's mapping,
  whether a vertical column exists, and any reason the sheet cannot be read as it is.
- A `failed` result for a spreadsheet carries the same per-sheet mapping data, so the reason can be
  shown next to what to fix.
- `MappingOverride` is per sheet, keyed by sheet name (CSV: one unnamed sheet):
  `{ [sheet]: { headerRow?, columns?, vertical? } }`.

S10d decides when to show the preview (for example at upload, which is also where a missing
vertical is asked).

### Format detection

From the bytes, in this order:

1. `%PDF-` → PDF.
2. ZIP signature: contains `word/document.xml` → DOCX; contains `xl/workbook.xml` → XLSX; any other
   ZIP → failed, "unsupported file".
3. OLE signature (legacy `.xls`/`.doc`) → failed, "save it as .xlsx or .docx".
4. Otherwise text: must decode as UTF-8 (BOM allowed) or UTF-16 with BOM, else failed. Text is CSV
   when at least 2 of its first 10 non-empty lines split into the same number (≥ 2) of columns on
   one delimiter (comma, semicolon or tab; the delimiter most lines share wins, ties go to comma,
   then semicolon, then tab), so a title row above the header does not hide the table, and every
   line from the first such line onward has that column count (an unbroken table: terms text
   mixes lines with one comma and lines without, so it stays TXT); otherwise TXT.

The extension is used only to break a weak tie in step 4, both ways: a `.txt` file is CSV only
when at least 3 lines share the delimiter; a `.csv` file is CSV even with one column. When the
content and the extension disagree, the content wins and the report says so.

### Spreadsheets (CSV, XLSX): code only

**Cells.** Each sheet becomes a grid of trimmed text cells (XLSX: the displayed text of each cell;
dates as `YYYY-MM-DD`). A merge over several rows is filled down in the master's column: every
cell of the master's own column in the range reads the master's text, so a name merged over three
rows names all three. Other columns of the range, and every cell of a one-row (horizontal) merge,
stay empty, so a section title merged across a row stays a name-only row. Empty rows are skipped. Every sheet of a workbook is read on its own.

**Header row.** The reader scans the first 20 rows. A header row is the first row in which at least
two cells match known header names, one of them a name column. It need not be row 1 (title rows
and notes above the header are normal). No such row → that sheet is not read, with the reason
"no header row found" and the list of known header names. A user's `mapping.headerRow` overrides the
detection.

**Columns.** A fixed table of known header names (case, spacing and punctuation ignored) maps each
column to one of:

- `name` (promotion name: "Promotion", "Name", "Offer", "Title", …) — required;
- `vertical` ("Vertical", "Product", "Category", …);
- a promotion-level field (`min_deposit`, `currency`, `terms_url`, `new_customers_only`,
  `country_restrictions`, `starts_on`, `ends_on`);
- a component-level field with a simple kind (money, percent, multiplier, odds, count, boolean,
  text, text_list, date, url);
- not mapped.

A header can carry a unit, e.g. `Min deposit (GBP)` maps to `min_deposit` and states the currency.
Two columns mapping to the same field is an error for that sheet (never "pick one"). Columns of
complex kinds (contribution maps, deposit tiers, boost ladders, ranges) are not mapped in S11 and are
listed as not mapped. The detected mapping — header row, each column's header and its field or
"not mapped" — is returned in the report; `mapping.columns` overrides it, also for a column past
the end of the header row (labelled `Column E`). An override to a field no cell reader can read
makes the sheet fail with "column C: <field> cannot be read from a cell"; the package exports
`MAPPABLE_FIELDS`, the fields a column can be mapped to, with their kind.

**Cell values.** Each mapped cell is read by its field's kind: `35x` → 35, `100%` → 100,
`£20` → 20 (and currency GBP), `Yes/No` → boolean, `a, b` → list (a line break in the cell also
separates items). Currency is taken from a cell or header only when it is stated unambiguously: an
ISO code written in upper case (`EUR`, not `eur`; `all` and `try` are words), `£` or `€`; `$` alone
states no currency. A space in a number is read only as a thousands separator (`1 000`, not
`3 5`). A count cell may carry only its field's own unit word (`7 days` under an expiry in days,
never `48 hours`). A `d/m/yyyy` date is read only when it cannot be read the other way (day above
12, or day equal to month); `03/04/2026` is not read. A cell that cannot be read is left out and
listed in the report as "not read: row 5, Wagering, 'see terms'". An empty cell is simply absent.

**Vertical** (owner decision, 2026-11-27). From the vertical column when there is one. Without one,
the user states one vertical for the whole file (`mapping.vertical`); the user's statement counts as
the source. Neither → the sheet fails with "say which product these promotions are for". A cell
value that is not a known vertical → that row fails. Components outside the active verticals are
dropped, as the gate drops them, and counted in the report.

**Rows to promotions** (owner decision, 2026-11-27). Rows with the same name (compared by words,
case ignored) become one promotion with one component per row, in row order. The grouping runs
across every sheet of the workbook, in sheet order (agent's call: one file is one operator's
lineup, so the same name is the same offer; a "Casino" sheet and a "Live casino" sheet holding
"Welcome Package" give one promotion with components in both verticals). A row with a unique
name is a one-component promotion. Promotion-level values must agree across a promotion's rows; if
they differ, that promotion fails with both values named. A row whose only non-empty cell is the
name (a section title, a footer) is not read ("only a name, no promotion values") and does not
reject a promotion of the same name. A promotion with a rejected row, or with rows on a sheet that
was not read, is rejected whole, never read as a smaller offer.

**raw_text.** The promotion's rows, each cell as a `Header: value` line, verbatim (a line break
inside a cell becomes a space, so one cell stays one line). `sources` lists
the rows (and sheet). The reader's document text is the same lines, so the raw_text check holds by
construction and is still run.

**Validation.** Each built promotion goes through `parsePromotion` (domain schema) and the same
active-vertical scope and raw_text checks the S03 gate applies. To keep one implementation, those
checks are exported from `packages/parser` (`gate.ts`) rather than copied. A row that fails is
reported with its row number and the schema's reason; the other rows still read.

This export is the only change to `packages/parser` sources (agent's call). Once S08's parser
version (a hash of the parser sources) is merged, it changes that version once, and every stored
item page is parsed once more. During development that is a handful of the owner's pages.

### Consequences of Option A

- Spreadsheet components have **no logic answers** (an unstated answer is absent, which the schema
  allows). Their comparison row is therefore "unclassified", and gap analysis for spreadsheet
  promotions is weaker than for scanned pages. This is honest (design brief §7a), and it is the
  owner's choice.
- Headers outside the known-names table are not read until the table grows or the user maps the
  column by hand.

### Prose (PDF, DOCX, TXT): text, then the S03 parser

**Text.** PDF (text per page, `unpdf`) and TXT keep every non-empty line of the source as its own
text line; a paragraph is a block of lines between blank lines. Joining a block's lines would make
one long line (a pdf.js page has no blank lines), and the parser, which picks raw_text as whole
lines, would then quote whole blocks of unrelated terms. DOCX: one text line per paragraph
(`mammoth` raw text gives real paragraphs). Whitespace is normalised with the parser's own
`normaliseSpace`, so the text the model sees and the text the gate checks are the same.

Normalisation is limited to what changes no word (agent's call, from the builder check): Unicode
NFKC (ligatures such as `ﬁ` become `fi`), soft hyphens removed, whitespace normalised. Words split
by a hyphen at a line end are **not** joined, and repeated page headers and footers are **not**
removed: both would change the source text, and raw_text must stay verbatim (rule 3).

**Text dump.** `pnpm documents:text <file>` prints the extracted text with its line locations. The
fixture README tells the owner to copy a PDF fixture's raw_text from this output, not from a PDF
viewer, whose copy differs from pdf.js output.

**Source map.** Every line of the document text records where it came from (`SourceLocation`:
PDF page and line, TXT line, DOCX paragraph). `sources` of a promotion are found by **whole-line**
matches of its raw_text lines (item mode builds raw_text from whole lines of the numbered text, so
each raw_text line is exactly one text line, less a leading `#` or `- ` marker the gate drops,
which the lookup drops too). A line that occurs more than once (for example "18+. T&Cs apply.") lists every place it
occurs; it never picks one. No parser change is needed for this.

**Parse.** The text is passed to `extractPromotions` as a `PageInput`: `text` = document text,
`url` = `file:<filename>`, `title` = filename, `capturedAt` from options, `verticals` from
options, `passes: ITEM_PASSES`. Long documents use the parser's existing chunking. After parsing,
each promotion's raw_text lines are looked up in the source map to fill `sources`.

**Failures.**
- A PDF where no page has a text layer → failed: "This PDF holds only images, no text. Scanned
  documents are not supported." Some pages without text → read the rest, report those pages.
- Encrypted PDF, corrupt file, empty document → failed with that reason.
- The parser's own failure (`report.failed`) → failed with that reason.
- The parser finds no promotion → failed: "no promotions found in the document".
- No `client` given for a prose document → failed (a programming error, not silent).

### Fixtures and tests

**Fixture structure.** Document fixtures live in `fixtures/documents/<name>/`: `document.<ext>`,
`meta.json` (filename, captured date, notes, active verticals, and for spreadsheets the vertical a
user would state if the file has no vertical column), `expected.json` (the existing item-page
format). `documents` is added to the loader's non-fixture directories, so the page corpus does not
change. The agent writes the structure and a README; the owner adds the files and their
`expected.json`.

**Unit tests** (from the phase file):
- a spreadsheet with its header in row 3 is mapped; one whose header cannot be found fails loudly;
  two columns on one field fail; an unreadable cell is reported, never filled;
- `sources` of a spreadsheet promotion name its rows; of a PDF promotion, its page and line;
- an image-only PDF fails with the clear message;
- promotions read from a document pass the same schema and have the same shape as scanned ones;
- format detection by content, including a wrong extension; legacy formats refused;
- vertical: from the column, from the user, missing → fails; out-of-scope → dropped.

Test files (small CSV, XLSX, DOCX, PDF, image-only PDF) are generated by test helpers or committed
as tiny synthetic files. They are made-up test inputs, not ground truth.

**Corpus tests** (offline):
- spreadsheet fixture: **exact match** (owner decision, 2026-11-27, gate G7): every promotion, its
  components in order, and every field value equal `expected.json`. The owner's `expected.json`
  holds no logic answers (Option A never fills them). `raw_text` is not compared character by
  character, since code builds it; it is checked to be non-empty and traceable to the promotion's
  rows;
- PDF fixture: every `raw_text` line in `expected.json` is found in the extracted document text
  (extraction completeness, no model needed).

**Live** (`pnpm documents:live`, a separate command on the owner's go, not a step of
`verify:s11`, so verifying never spends money): the PDF fixture parsed through the model. **Information only**
(owner decision, 2026-11-27): the run reports its numbers and is not a gate; S11 has no document
accuracy threshold. Accuracy work on documents, if wanted, is a later phase like S03b. PDF heading
detection is therefore out of scope.

The two pass rules above are added to the ratified thresholds table in
`docs/05-execution-plan.md` as S11 rows, confirmed 2026-11-27.

**Acceptance `pnpm verify:s11`:** typecheck, lint, format, unit tests (`packages/documents`,
`scripts/verify`, `tests/guards`), corpus tests for documents. The corpus step fails while no
document fixture exists, so S11 cannot look green before the owner adds them.

## Left to the builder

- The exact known-header-names table and cell-reading rules per kind, within the rules above.
- Paragraph splitting details for PDF text.
- File size limit and its message.
- Report wording, as long as every failure names what to do.

## Changes after the final review (2026-11-27)

Made by the build controller under rule 2 (never guess) and rule 3 (traceability); the owner is
asked to confirm them (PROGRESS.md, S11 entry).

- **Text lines.** PDF and TXT keep every non-empty line as its own text line; a paragraph is a
  blank-line block. DOCX stays one line per paragraph.
- **Locations.** Line-level: PDF `{ page, line }`, TXT `{ line }` (line in the file, blank lines
  counted), DOCX `{ paragraph }`, spreadsheets `{ sheet?, row }`.
- **Sources of marker lines.** A document line that starts with `#` or `- ` is traced, as the gate
  drops that marker from raw_text.
- **Currency codes.** Read only in upper case as written, or as `£`/`€` (cells, headers and the
  currency column).
- **Numbers.** A space only as a thousands separator, and after space groups a mark followed by
  exactly three digits (`1 000.000`) is not read: it may be another thousands group. Count cells
  accept only their field's own unit word.
- **Dates.** `d/m/yyyy` only when it cannot be read the other way.
- **Name-only rows.** Not read; they do not reject a promotion of the same name.
- **Sheets not read.** A promotion with rows on a sheet that was not read is rejected whole; a sheet
  whose names cannot be told gets its own rejected line, and the other sheets' promotions are read.
- **Report lines.** `notRead` lines are one line each: line breaks in a header or cell become spaces,
  as in raw_text. A name-only row never becomes the reason a file gave no promotion.
- **Expiry date.** The header `Expiry date` no longer maps to `ends_on`: it often means the bonus
  expiry after it is credited, not the end of the promotion. `End date`, `Ends on`, `Valid until` and
  `Valid to` still do.
- **Merged cells.** Filled down in the master's column only; other columns of the range and
  one-row (horizontal) merges stay empty.
- **Overrides.** A target no cell reader can read fails the sheet; a column past the header row's
  end can be mapped, up to Excel's last column (index 16383, `XFD`); an index outside 0–16383 fails
  the sheet. `MAPPABLE_FIELDS` is exported for S10d. `previewDocument` takes the mapping.
- **Detection.** The delimiter is the one most of the first 10 lines share (a title row no longer
  hides a table); a `.txt` file needs 3 such lines to be CSV.
- **Zero promotions = failed**, with a reason, for spreadsheets and prose.
- **Known limit.** exceljs drops `\` escapes in number formats when it loads a workbook, so a cell
  formatted `0\%` is still read as a percent. The code ignores escaped and quoted `%` and `[...]`
  sections, but it never sees the escape from exceljs.

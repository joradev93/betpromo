# S11 Document Parsing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A library `@betpromo/documents` that reads an operator's own promotions file (CSV, XLSX, PDF, DOCX, TXT) into validated `ParsedPromotion`s with traceable sources.

**Architecture:** Format is detected from the bytes. Spreadsheets become a grid of text cells, a header row and column mapping are detected, and code builds one promotion per name (components per row) with no model call. Prose formats become numbered-free plain text plus a source map and go through the existing S03 `extractPromotions` (item mode, `ITEM_PASSES`). Both paths end in the same validation the S03 gate applies, exported once from `packages/parser`.

**Tech Stack:** TypeScript (ESM, Node ≥ 22), pnpm workspace, Vitest, zod 4, `exceljs`, `csv-parse`, `mammoth`, `unpdf`.

**Spec:** `docs/superpowers/specs/2026-11-27-s11-document-parsing-design.md` (approved 2026-11-27). Phase file: `docs/phases/S11-documents.md`.

## Global Constraints

- **No commits.** The owner reviews the working tree (global rule). Every task ends with "leave uncommitted", never `git commit`.
- CLAUDE.md rule 2: a value the file does not state is left out. No `null`, no `0`, no `''` as filler.
- CLAUDE.md rule 3: every promotion has `raw_text`; every `raw_text` line is verbatim document text.
- CLAUDE.md rule 8: only active verticals; components outside them are dropped and counted.
- CLAUDE.md rule 9: no model id outside `packages/domain/src/models.ts` (guard `tests/guards/model-ids.unit.test.ts`).
- AGENTS.md rule 4 and 9: the agent never writes `fixtures/documents/**/expected.json` content or real document fixtures.
- Test layers by suffix: `*.unit.test.ts`, `*.corpus.test.ts` (offline; network throws). No network, no `Date.now()`.
- Spreadsheets: no model call, no logic answers (owner, Option A). Prose: `extractPromotions` with `passes: ITEM_PASSES`.
- Header search: first **20** non-empty rows; a header row has **≥ 2** known-header cells, one of them a `name` column.
- Currency from text only for ISO codes, `£` (GBP), `€` (EUR); `$` states no currency.
- Text normalisation: NFKC, soft hyphen (U+00AD) removed, `normaliseSpace`. Line-end hyphens not joined; page headers/footers kept.
- Failure message for an image-only PDF, verbatim: `This PDF holds only images, no text. Scanned documents are not supported.`
- Spreadsheet corpus pass rule: exact match except `raw_text` (owner, G7, 2026-11-27). PDF live run: information only.
- Files over **20 MB** are refused (builder's call per spec "Left to the builder").

## Review Focus

1. A CSV saved by Excel in a European locale (semicolon delimiter, decimal comma `35,5x`) — expected: semicolon detected; `35,5` read as 35.5 only in a multiplier/percent/money cell. Test in Task 3 and Task 5.
2. A header cell with trailing notes or a unit, `Min. deposit (£)` / `Wagering*` — expected: maps to `min_deposit` (currency GBP) / `wagering_requirement`. Test in Task 4.
3. A row with the name cell empty between filled rows — expected: that row is reported `row N: no promotion name` and skipped, never merged into the previous promotion. Test in Task 6.
4. The same promotion name with different spacing/case on two rows (`Welcome  Package`, `welcome package`) — expected: one promotion; its `name` is the first row's text. Test in Task 6.
5. A PDF where one page has text and another is image-only — expected: read, with `report.pagesWithoutText: [2]`. Test in Task 7.

---

## File structure

```
packages/documents/
  package.json, tsconfig.json
  src/index.ts            public exports
  src/types.ts            DocumentFile, SourceLocation, DocumentPromotion, DocumentResult, SheetMapping, MappingOverride
  src/detect.ts           detectFormat(bytes, filename)
  src/cells.ts            readCell(kind, text) — cell text → field value
  src/headers.ts          KNOWN_HEADERS table, headerTarget(text)
  src/mapping.ts          findHeaderRow(rows), mapColumns(headerRow)
  src/grid.ts             readCsv(text), readXlsx(bytes) → Sheet[]
  src/sheet-promotions.ts sheetPromotions(sheets, opts), previewSheets(sheets)
  src/prose-text.ts       proseText(format, bytes) → DocumentText
  src/prose-parse.ts      parseProse(doc, opts)
  src/read.ts             readDocument, previewDocument
  test/build.ts           storedZip, minimalDocx, minimalPdf, xlsxBytes (test inputs only)
  src/*.unit.test.ts
packages/parser/src/gate.ts        + export checkBuilt
scripts/documents/fixtures.ts      loadDocumentFixtures()
scripts/documents/cli.ts           text <file> | check | live
tests/corpus/documents.corpus.test.ts
fixtures/documents/README.md
scripts/eval/fixtures.ts           NOT_FIXTURES += 'documents'
scripts/verify/steps.ts            + S11
docs/05-execution-plan.md          + S11 threshold rows
package.json                       + dependency, scripts documents:text, documents:live
```

---

### Task 1: Package, shared types, format detection, test builders

**Files:**
- Create: `packages/documents/package.json`, `packages/documents/tsconfig.json` (copy `packages/identity/tsconfig.json`), `src/types.ts`, `src/detect.ts`, `src/index.ts`, `test/build.ts`
- Modify: root `package.json` (dependency `"@betpromo/documents": "workspace:^"`)
- Test: `packages/documents/src/detect.unit.test.ts`

**Interfaces:**
- Produces (`types.ts`):
  ```ts
  export type DocumentFormat = 'pdf' | 'docx' | 'txt' | 'csv' | 'xlsx';
  export interface DocumentFile { readonly bytes: Uint8Array; readonly filename: string }
  export type SourceLocation =
    | { readonly sheet?: string; readonly row: number }        // 1-based spreadsheet row
    | { readonly page: number; readonly paragraph: number }    // PDF, both 1-based
    | { readonly paragraph: number };                          // DOCX, TXT
  export interface DocumentPromotion { readonly promotion: ParsedPromotion; readonly sources: readonly SourceLocation[] }
  export type Detected =
    | { readonly ok: true; readonly format: DocumentFormat; readonly note?: string }
    | { readonly ok: false; readonly reason: string };
  ```
- Produces (`detect.ts`): `detectFormat(file: DocumentFile): Detected`
- Produces (`test/build.ts`): `storedZip(entries: Record<string, string>): Uint8Array` (method 0, CRC via `zlib.crc32`), `minimalDocx(paragraphs: string[]): Uint8Array`, `minimalPdf(pages: (string[] | null)[]): Uint8Array` (each page: lines of Helvetica text, or `null` for a page with no text operators), `xlsxBytes(sheets: Record<string, (string | number | Date)[][]>): Promise<Uint8Array>` (exceljs writer).

- [ ] **Step 1:** Create the package: `"name": "@betpromo/documents"`, `"exports": { ".": "./src/index.ts" }`, `typecheck` script, dependencies `@betpromo/domain`, `@betpromo/parser` (workspace), `exceljs`, `csv-parse`, `mammoth`, `unpdf`. Run `pnpm install`. Expected: lockfile updated, no errors.
- [ ] **Step 2: Write failing tests** in `detect.unit.test.ts`:
  - `minimalPdf([['a']])` named `x.txt` → `{ ok: true, format: 'pdf', note: 'content is pdf; the name says .txt' }`
  - `minimalDocx(['a'])` → `docx`; `xlsxBytes({ S: [['Name']] })` → `xlsx`
  - `storedZip({ 'a.txt': 'x' })` → `{ ok: false, reason: 'unsupported file: a ZIP archive that is neither .docx nor .xlsx' }`
  - bytes `D0 CF 11 E0 A1 B1 1A E1` + padding → `{ ok: false, reason: 'legacy Office file (.xls or .doc): save it as .xlsx or .docx' }`
  - `'Name,Wagering\nA,35x\nB,40x\n'` → `csv`; `'Name;Wagering\nA;35x\n'` → `csv`; `'Name\tWagering\nA\t35x\n'` → `csv`
  - `'Welcome bonus. 100% up to £100.\n\nTerms apply.'` → `txt`
  - `'Name\nA\n'` named `a.csv` → `csv` (extension breaks the tie: one column); same named `a.txt` → `txt`
  - bytes `FF FE 41 00` (UTF-16LE BOM) decode; bytes `C3 28` (invalid UTF-8) → `{ ok: false, reason: 'not a readable text file (unknown encoding)' }`
  - 20 MB + 1 byte → `{ ok: false, reason: 'file is larger than 20 MB' }`
- [ ] **Step 3: Run** `pnpm exec vitest run --project unit packages/documents` → FAIL (`detectFormat` missing).
- [ ] **Step 4: Implement `detectFormat`.** ZIP: look for the entry names `word/document.xml` / `xl/workbook.xml` in the bytes (names are stored uncompressed in local headers). CSV rule: first ≤ 10 non-empty lines all split (quote-aware) into the same count ≥ 2 on one of `,` `;` `\t`. Export `decodeText(bytes): string | undefined` for later tasks (UTF-8 with or without BOM, UTF-16LE/BE with BOM, `fatal: true`).
- [ ] **Step 5: Run** the same command → PASS. Run `pnpm typecheck` → exit 0.
- [ ] **Step 6:** Leave uncommitted.

### Task 2: Export the gate's checks for built promotions

**Files:**
- Modify: `packages/parser/src/gate.ts`, `packages/parser/src/index.ts`
- Test: `packages/parser/src/gate.unit.test.ts` (add a `describe('checkBuilt')`)

**Interfaces:**
- Produces:
  ```ts
  export type BuiltCheck =
    | { readonly ok: true; readonly promotion: ParsedPromotion; readonly droppedVerticals: readonly string[] }
    | { readonly ok: false; readonly outOfScope: true; readonly droppedVerticals: readonly string[] }
    | { readonly ok: false; readonly outOfScope?: never; readonly reasons: readonly string[] };
  export function checkBuilt(input: unknown, ctx: GateContext): BuiltCheck;
  ```
  Same steps as `gate()` for one item, minus the model-only parts (`toDomainInput`, `dropNeverWritten`): `noComponents` → `inScope` (all components out of scope → `outOfScope`) → `parsePromotion` → `notOnPage` against `ctx.text` (plain text; no line numbers).

- [ ] **Step 1: Write failing tests:** a valid built promotion (one `casino` component, `raw_text: 'Name: Spins\nFree spins: 50'`, text containing those lines) → `ok: true`; a `sports` component with verticals `{casino, multi}` → `outOfScope: true, droppedVerticals: ['sports']`; one `sports` + one `casino` → ok with one component, `droppedVerticals: ['sports']`; `max_win: '£100'` → `ok: false` with a reason naming `max_win`; a raw_text line not in `ctx.text` → reason starting `raw_text lines not found on the page:`; `components: []` → reason starting `components is empty`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit packages/parser/src/gate.unit.test.ts` → FAIL.
- [ ] **Step 3: Implement** `checkBuilt` reusing the existing private helpers; refactor `gate()` to call the shared pieces so the checks exist once. Export from `index.ts`.
- [ ] **Step 4: Run** the parser unit tests: `pnpm exec vitest run --project unit packages/parser` → PASS (all old gate tests still pass).
- [ ] **Step 5:** Leave uncommitted.

### Task 3: Cell readers

**Files:**
- Create: `packages/documents/src/cells.ts`
- Test: `packages/documents/src/cells.unit.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export type CellKind = 'money' | 'percent' | 'multiplier' | 'odds' | 'count' | 'boolean'
    | 'text' | 'text_list' | 'date' | 'url' | 'currency';
  export type CellRead = { readonly ok: true; readonly value: unknown; readonly currency?: string } | { readonly ok: false };
  export function readCell(kind: CellKind, text: string): CellRead;
  ```

- [ ] **Step 1: Write failing tests** (table-driven, each row `kind, text → result`):
  - multiplier: `35x`→35, `35 x`→35, `x35`→35, `35`→35, `35,5x`→35.5, `see terms`→not ok
  - percent: `100%`→100, `100`→100, `12,5 %`→12.5, `-5%`→not ok
  - money: `£20`→20 cur GBP, `20 GBP`→20 cur GBP, `€1.000,50`→1000.5 cur EUR, `$50`→50 no currency, `1,000`→1000, `free`→not ok
  - odds: `1.5`→1.5, `1/2`→1.5 (fractional), `1.0`→not ok
  - count: `7`→7, `7 days`→7, `7.5`→not ok
  - boolean: `Yes/yes/Y/true/1`→true, `No/no/N/false/0`→false, `maybe`→not ok
  - text_list: `Slots, Roulette; Blackjack`→`['Slots','Roulette','Blackjack']`, `Slots, Slots`→`['Slots']`
  - date: `2026-12-24`→same, `24/12/2026`→`2026-12-24` (day first), `12/24/2026`→not ok, `31/02/2026`→not ok
  - url: `https://x.com/t`→same, `x.com/t`→not ok
  - currency: `gbp`→`GBP`, `£`→`GBP`, `$`→not ok
  - text: `  Spins  `→`Spins`; any kind with `''` → not ok
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Decimal comma rule: a comma followed by exactly 1–2 digits at the end is a decimal mark; a comma followed by 3 digits is a thousands separator. Every returned value must pass `fieldSchema(kind)` from `@betpromo/domain` (assert it inside `readCell`; a value that fails → not ok).
- [ ] **Step 4: Run** → PASS. **Step 5:** Leave uncommitted.

### Task 4: Known headers, header row, column mapping

**Files:**
- Create: `packages/documents/src/headers.ts`, `packages/documents/src/mapping.ts`
- Test: `packages/documents/src/mapping.unit.test.ts`

**Interfaces:**
- Consumes: `CellKind` (Task 3), `FIELD_KIND` (`@betpromo/domain`).
- Produces:
  ```ts
  export type ColumnTarget =
    | { readonly kind: 'name' } | { readonly kind: 'vertical' }
    | { readonly kind: 'promotion'; readonly field: 'min_deposit' | 'currency' | 'terms_url' | 'new_customers_only' | 'country_restrictions' | 'starts_on' | 'ends_on'; readonly currency?: string }
    | { readonly kind: 'component'; readonly field: ComponentFieldName; readonly currency?: string };
  export function headerTarget(header: string): ColumnTarget | undefined;   // headers.ts
  export interface ColumnMapping { readonly index: number; readonly header: string; readonly target?: ColumnTarget }
  export interface SheetMapping {
    readonly sheet?: string; readonly headerRow?: number; readonly candidates: readonly number[];
    readonly columns: readonly ColumnMapping[]; readonly hasVertical: boolean; readonly problem?: string;
  }
  export interface SheetOverride { readonly headerRow?: number; readonly columns?: Readonly<Record<number, ColumnTarget | null>>; readonly vertical?: Vertical }
  export type MappingOverride = Readonly<Record<string, SheetOverride>>;   // key: sheet name; CSV uses ''
  export function mapSheet(rows: readonly (readonly string[])[], sheet: string | undefined, override?: SheetOverride): SheetMapping;
  ```
  `rows` are 1-based by position+1 in the returned numbers. `columns: { 3: null }` unmaps column 3.

- [ ] **Step 1: Write failing tests:**
  - `headerTarget`: `Promotion`, `Offer name`, `Title` → name; `Product`, `Vertical` → vertical; `Wagering`, `WR`, `Wagering*`, `Wagering requirement (x)` → `wagering_requirement`; `Min. deposit (£)` → promotion `min_deposit` currency GBP; `Max win (EUR)` → component `max_win` currency EUR; `Free spins` / `Spins` → component `spins_count`; `Game weighting` → `undefined` (complex kind, not mapped); `Notes` → `undefined`.
  - Every component target's field has a kind in `CellKind` (loop over the table: guards against mapping a complex kind).
  - `mapSheet`: header in row 3 under a title row and a blank-cell row → `headerRow: 3`; no row with ≥ 2 known headers in the first 20 → `problem: 'no header row found in the first 20 rows; known headers include: Promotion, Wagering, …'` (first 8 known names); two columns `Wagering` and `WR` → `problem: 'columns B and C both map to wagering_requirement'`; known headers but no name column → `problem: 'no promotion name column'`; `override.headerRow: 4` wins over detection; `override.columns: { 2: null }` makes column 2 not mapped; `candidates` lists every qualifying row (e.g. `[3, 9]` when a second header repeats lower down) and `headerRow` is the first.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Header comparison key: NFKC, lowercase, text in `()` / `[]` taken out as a unit, `*`/`.`/`:` removed, spaces collapsed. Column letters in messages: `A`, `B`, … `AA`.
- [ ] **Step 4: Run** → PASS. **Step 5:** Leave uncommitted.

### Task 5: Grids from CSV and XLSX

**Files:**
- Create: `packages/documents/src/grid.ts`
- Test: `packages/documents/src/grid.unit.test.ts`

**Interfaces:**
- Produces: `export interface Sheet { readonly name?: string; readonly rows: readonly (readonly string[])[] }`; `readCsv(text: string): Sheet[]`; `readXlsx(bytes: Uint8Array): Promise<Sheet[]>`. Rows keep their position (an empty row stays an empty array) so row numbers match the file.

- [ ] **Step 1: Write failing tests:** CSV with `"Deposit, then play",35x` keeps one cell; semicolon CSV; CRLF lines; ragged rows allowed; XLSX from `xlsxBytes` with two sheets `Casino`, `Live casino` → two `Sheet`s with names; a `Date` cell → `2026-12-24`; a number cell formatted `0%` → its displayed text `100%`; a merged cell's value appears in its first cell only.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** with `csv-parse/sync` (`relax_column_count: true`, delimiter from the same rule as `detectFormat`) and exceljs (`cell.text`, dates via `cell.value instanceof Date`). **Step 4: Run** → PASS. **Step 5:** Leave uncommitted.

### Task 6: Spreadsheet rows to promotions, and the preview

**Files:**
- Create: `packages/documents/src/sheet-promotions.ts`
- Test: `packages/documents/src/sheet-promotions.unit.test.ts`

**Interfaces:**
- Consumes: `Sheet` (T5), `mapSheet`/`MappingOverride`/`SheetMapping` (T4), `readCell` (T3), `checkBuilt` (T2).
- Produces:
  ```ts
  export interface SheetReport {
    readonly mappings: readonly SheetMapping[];
    readonly notRead: readonly string[];          // "row 5, Wagering: 'see terms'"
    readonly rejected: readonly string[];         // "row 7: no promotion name" / "Spins: <schema reason>"
    readonly droppedVerticals: readonly string[]; // one entry per dropped component, "row 9: sports"
  }
  export function sheetPromotions(sheets: readonly Sheet[], opts: { verticals: ReadonlySet<Vertical>; mapping?: MappingOverride }):
    { ok: true; promotions: DocumentPromotion[]; report: SheetReport } | { ok: false; reason: string; report: SheetReport };
  export function previewSheets(sheets: readonly Sheet[], mapping?: MappingOverride): readonly (SheetMapping & { readonly firstRows: readonly (readonly string[])[] })[];
  ```
  Vertical cell values: `casino`/`slots`→`casino`, `live casino`/`live`→`live_casino`, `sports`/`sportsbook`/`betting`→`sports`, `poker`, `bingo`, `virtuals`, `multi`/`all`→`multi` (header key rules from Task 4). Anything else → row rejected `row N: unknown product 'X'`.

- [ ] **Step 1: Write failing tests** (sheets built inline as `Sheet` objects):
  - one row `Name: Spins Friday, Product: Casino, Free spins: 50, Wagering: 35x` → one promotion, one `casino` component with `spins_count: 50` and `wagering_requirement: 35`, `logic: {}`, `raw_text: 'Name: Spins Friday\nProduct: Casino\nFree spins: 50\nWagering: 35x'` (header text exactly as in the file, cell text exactly as in the file, empty cells skipped), `sources: [{ row: 2 }]`
  - two rows named `Welcome Package` (one Casino, one Live casino; second spelled `welcome  package`) → one promotion, 2 components in row order, `name: 'Welcome Package'`, `sources: [{row:2},{row:3}]`
  - grouping across sheets: same name on sheet `Casino` row 2 and sheet `Live` row 2 → one promotion, `sources: [{sheet:'Casino',row:2},{sheet:'Live',row:2}]`
  - promotion-level conflict: `Min deposit` `£10` and `£20` on two rows of one name → `rejected` has `Welcome Package: min_deposit differs between rows 2 (£10) and 3 (£20)`, promotion not returned
  - no vertical column, no override → `ok: false, reason: 'say which product these promotions are for: the sheet has no product column'`; same with `mapping: { '': { vertical: 'casino' } }` → read, component vertical `casino`
  - a `Sports` row with verticals `{casino, live_casino, multi}` → not returned, `droppedVerticals: ['row 2: sports']`
  - an empty name cell between rows → `rejected: ['row 3: no promotion name']`, neighbours unaffected
  - `Wagering: see terms` → field absent, `notRead: ["row 2, Wagering: 'see terms'"]`
  - every promotion returned passes `parsedPromotionInputSchema` and its raw_text lines are all in the reader's document text
  - all sheets fail their mapping → `ok: false` with the first sheet's `problem`; a sheet with a problem next to a good sheet → good sheet read, problem kept in `report.mappings`
  - `previewSheets` returns `firstRows` (first 10 rows) and the same mapping `sheetPromotions` uses
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** Document text for `checkBuilt` = every raw_text line of every row of the sheets, joined by `\n`. Currency: a promotion-level `currency` column wins; else the currency stated by `min_deposit` cells/headers, when all agree; disagreeing currencies → rejected with both named.
- [ ] **Step 4: Run** → PASS. **Step 5:** Leave uncommitted.

### Task 7: Prose text with a source map

**Files:**
- Create: `packages/documents/src/prose-text.ts`
- Test: `packages/documents/src/prose-text.unit.test.ts`

**Interfaces:**
- Consumes: `decodeText` (T1), `normaliseSpace` (`@betpromo/parser`).
- Produces:
  ```ts
  export interface DocumentText { readonly text: string; readonly locations: readonly (SourceLocation | undefined)[] } // locations[i] = line i (0-based); undefined for blank separator lines
  export type ProseRead = { ok: true; doc: DocumentText; pagesWithoutText: readonly number[] } | { ok: false; reason: string };
  export function proseText(format: 'pdf' | 'docx' | 'txt', bytes: Uint8Array): Promise<ProseRead>;
  export function normaliseLine(line: string): string; // NFKC, U+00AD removed, normaliseSpace
  ```
  One paragraph = one line; paragraphs separated by one blank line.

  > **Note (final review, 2026-11-27):** superseded for PDF and TXT. PDF and TXT keep every
  > non-empty line as its own text line (a paragraph is a blank-line block); DOCX stays one line per
  > paragraph. Locations are line-level: PDF `{ page, line }`, TXT `{ line }` (line in the file),
  > DOCX `{ paragraph }`. See the design's "Changes after the final review".

- [ ] **Step 1: Write failing tests:**
  - TXT `'A b.\n\nC\nd.'` → lines `['A b.', '', 'C d.']`, locations `[{paragraph:1}, undefined, {paragraph:2}]`
  - `normaliseLine('ﬁve­fold  spins')` → `'fivefold spins'`; `'wager-\ning'` stays with the hyphen (`'wager- ing'`)
  - DOCX `minimalDocx(['Welcome', 'Terms apply'])` → two paragraphs
  - PDF `minimalPdf([['Weekly spins', '50 spins'], ['Terms']])` → locations name page 1 and page 2
  - PDF `minimalPdf([null])` → `{ ok: false, reason: 'This PDF holds only images, no text. Scanned documents are not supported.' }`
  - PDF `minimalPdf([['A'], null])` → ok, `pagesWithoutText: [2]`
  - truncated PDF bytes → `{ ok: false, reason: 'the PDF cannot be read: <pdf.js message>' }`
  - an encrypted PDF (pdf.js `PasswordException`) → `'the PDF is password-protected'`; test by passing bytes of a PDF with an `/Encrypt` trailer entry built in `test/build.ts` (`minimalPdf(pages, { encrypted: true })`), asserting the reason
  - empty TXT / DOCX with no text → `'the document has no text'`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** PDF: `getDocumentProxy` + `extractText(pdf, { mergePages: false })`; a page's paragraphs split on blank lines in pdf.js output. DOCX: `mammoth.extractRawText({ buffer })`, paragraphs split on `\n\n`.
- [ ] **Step 4: Run** → PASS. **Step 5:** Leave uncommitted.

### Task 8: Prose through the S03 parser, and sources

**Files:**
- Create: `packages/documents/src/prose-parse.ts`
- Test: `packages/documents/src/prose-parse.unit.test.ts`

**Interfaces:**
- Consumes: `DocumentText` (T7), `extractPromotions`, `ITEM_PASSES`, `ModelClient`, `ParseReport` (`@betpromo/parser`).
- Produces: `parseProse(doc: DocumentText, opts: { client: ModelClient; verticals: ReadonlySet<Vertical>; capturedAt: string; filename: string }): Promise<{ ok: true; promotions: DocumentPromotion[]; parse: ParseReport } | { ok: false; reason: string; parse: ParseReport }>`; `sourcesOf(rawText: string, doc: DocumentText): SourceLocation[]` (whole-line matches after `normaliseLine`; every occurrence; document order; no duplicates).

- [ ] **Step 1: Write failing tests** with a scripted fake `ModelClient` (same pattern as `packages/parser/src/extract.unit.test.ts`): the request's `user` contains `Page URL: file:offers.pdf` and `Page title: offers.pdf`; two passes are made (`ITEM_PASSES`); a promotion whose raw_lines cover lines on page 2 gets `sources: [{page:2, paragraph:1}]`; a raw_text line `18+. T&Cs apply.` present on pages 1 and 3 → both locations; `report.failed` → `{ ok: false, reason: <failed text> }`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**: `extractPromotions({ text: doc.text, url: \`file:${filename}\`, title: filename, capturedAt }, { client, verticals, passes: ITEM_PASSES })`. **Step 4: Run** → PASS. **Step 5:** Leave uncommitted.

### Task 9: `readDocument` and `previewDocument`

**Files:**
- Create: `packages/documents/src/read.ts`; Modify: `src/index.ts`
- Test: `packages/documents/src/read.unit.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface ReadOptions { readonly verticals: ReadonlySet<Vertical>; readonly capturedAt: string; readonly client?: ModelClient; readonly mapping?: MappingOverride }
  export type DocumentResult =
    | { readonly status: 'read'; readonly format: DocumentFormat; readonly promotions: readonly DocumentPromotion[]; readonly report: DocumentReport }
    | { readonly status: 'failed'; readonly format?: DocumentFormat; readonly reason: string; readonly report?: DocumentReport };
  export interface DocumentReport { readonly note?: string; readonly sheets?: SheetReport; readonly pagesWithoutText?: readonly number[]; readonly parse?: ParseReport }
  export function readDocument(file: DocumentFile, opts: ReadOptions): Promise<DocumentResult>;
  export function previewDocument(file: DocumentFile): Promise<{ status: 'preview'; format: 'csv' | 'xlsx'; sheets: ReturnType<typeof previewSheets> } | { status: 'failed'; reason: string }>;
  ```
  `index.ts` exports these, the types from `types.ts`, `SheetMapping`, `SheetOverride`, `MappingOverride`, `ColumnTarget`.

- [ ] **Step 1: Write failing tests:**
  - CSV end to end (bytes) → `status: 'read', format: 'csv'`, one promotion; **no** `client` needed and the fake client records zero calls when given
  - PDF with no `client` → `{ status: 'failed', format: 'pdf', reason: 'a model client is needed to read a pdf document' }`
  - previewDocument on a PDF → `{ status: 'failed', reason: 'a preview exists for spreadsheets only' }`
  - **shape:** a promotion read from a CSV and a promotion from `fixtures/<any item fixture>/expected.json` have the same key set at promotion level, and both pass `parsedPromotionInputSchema` (phase file: "indistinguishable in shape")
  - unsupported ZIP → `failed` with the detect reason; failed spreadsheet result carries `report.sheets.mappings`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** the dispatch. **Step 4: Run** `pnpm exec vitest run --project unit packages/documents` → PASS; `pnpm typecheck` → exit 0. **Step 5:** Leave uncommitted.

### Task 10: Document fixtures structure, corpus tests, CLI

**Files:**
- Create: `fixtures/documents/README.md`, `scripts/documents/fixtures.ts`, `scripts/documents/cli.ts`, `tests/corpus/documents.corpus.test.ts`, `scripts/documents/fixtures.unit.test.ts`
- Modify: `scripts/eval/fixtures.ts` (`NOT_FIXTURES` += `'documents'`), root `package.json` scripts `"documents:text": "tsx scripts/documents/cli.ts text"`, `"documents:live": "tsx scripts/documents/cli.ts live"`

**Interfaces:**
- Consumes: `readDocument`, `proseText`, `detectFormat` (T1–T9); `expectedFileSchema` (`scripts/eval/fixtures.ts`); `activeVerticals` (`@betpromo/domain`).
- Produces:
  ```ts
  // fixtures/documents/<name>/  document.<pdf|docx|txt|csv|xlsx>, meta.json, expected.json (page: 'item')
  export const documentMetaSchema: z.ZodType<{ filename: string; captured_at: string /* YYYY-MM-DD */; products: Product[]; vertical?: Vertical; notes: string }>;
  export interface DocumentFixture { id: string; dir: string; file: DocumentFile; format: DocumentFormat; meta: DocumentMeta; expected: Expected }
  export function loadDocumentFixtures(root?: string): { fixtures: DocumentFixture[]; problems: { id: string; reason: string }[] };
  export function compareExact(actual: readonly ParsedPromotion[], expected: readonly ParsedPromotion[]): string[]; // differences; [] = equal. raw_text ignored; promotions matched by order
  ```
- CLI: `text <file>` prints `L<n> <location> | <line>` per line; `check` exits 1 unless the loader has no problems and at least one spreadsheet (csv/xlsx) and one PDF fixture exist, printing which is missing; `live` parses every PDF fixture with `anthropicClient` (same env, budget and spend ledger as `scripts/eval/live-cli.ts`), prints field/row/evidence numbers via the existing scorecard functions in `scripts/eval/`, and writes nothing to `fixtures/`.

- [ ] **Step 1: Write failing unit tests** for the loader (temp dirs under the test's own tmp folder): missing `expected.json` → problem; bad meta → problem; a CSV fixture loads with `format: 'csv'`; `compareExact` reports `promotion 1 (Spins): components[0].wagering_requirement: 35 ≠ 40` and ignores a differing `raw_text`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit scripts/documents` → FAIL. **Step 3: Implement** loader, `compareExact`, CLI.
- [ ] **Step 4: Write** `documents.corpus.test.ts`: for each spreadsheet fixture, `readDocument` with `activeVerticals(meta.products)` and `mapping: { '': { vertical } }` (or per sheet) when `meta.vertical` is set → `compareExact(...)` is `[]` and every promotion's raw_text is non-empty with ≥ 1 source; for each PDF fixture, every raw_text line of `expected.json` (after `normaliseLine`) is a whole line of `proseText(...).doc.text`; loader `problems` is `[]`. With zero fixtures the test passes (the presence check is `cli.ts check`, not the corpus suite, so `pnpm test:corpus` in earlier phases stays green).
- [ ] **Step 5:** Write `fixtures/documents/README.md`: folder layout, meta fields, that `expected.json` is written by a person, has no logic answers for spreadsheets, and that PDF raw_text is copied from `pnpm documents:text <file>` output.
- [ ] **Step 6: Run** `pnpm test:corpus` → PASS; `pnpm exec tsx scripts/documents/cli.ts check` → exit 1 with `missing: a spreadsheet fixture, a PDF fixture`. **Step 7:** Leave uncommitted.

### Task 11: Acceptance wiring, thresholds, journal

**Files:**
- Modify: `scripts/verify/steps.ts` (+ `S11`), `docs/05-execution-plan.md` (thresholds table), `PROGRESS.md`
- Test: `scripts/verify/verify.unit.test.ts` (existing tests must stay green)

- [ ] **Step 1:** Add `S11` steps: typecheck; lint; format; unit tests `packages/documents packages/parser scripts/documents scripts/verify tests/guards`; corpus tests `pnpm -s test:corpus`; `document fixtures present (one spreadsheet, one PDF)` → `pnpm exec tsx scripts/documents/cli.ts check`. No `liveOnly` step (the live run is `pnpm documents:live`, information only, on the owner's go).
- [ ] **Step 2:** Add two rows to the ratified thresholds table, confirmed ☑ 2026-11-27: `S11 | spreadsheet fixture read exactly as expected.json (raw_text excluded)` and `S11 | live PDF run: information only, no threshold`.
- [ ] **Step 3: Run** `pnpm verify:s11` → expected **FAIL only at** "document fixtures present" (every earlier step PASS). Run `pnpm verify` → PASS (S11 is not `done`, so it is not in the regression).
- [ ] **Step 4:** Append a `PROGRESS.md` entry `## S11 — Document parsing — 2026-11-27`, `Status: blocked`, naming what the owner must add (one spreadsheet and one terms PDF under `fixtures/documents/`, each with `meta.json` and a hand-written `expected.json`), the test counts, and the deferred items (storage, upload, progress screen → S10d).
- [ ] **Step 5:** Leave everything uncommitted and report the changed files.

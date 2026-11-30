# Document fixtures (S11)

Real documents that an operator might upload: a terms PDF, a promotions spreadsheet, a DOCX or a
text file. Each one is stored with the correct answers, written by a person. They prove that
reading a document gives the right promotions.

An agent never creates or edits anything here except this README (AGENTS.md rule 4). You add the
fixtures.

## Folder layout

One folder per document, named `<operator>-<what>-<YYYY-MM-DD>`, all lowercase, for example
`acme-welcome-offers-2026-11-27`.

```
fixtures/documents/acme-welcome-offers-2026-11-27/
  document.xlsx      the file exactly as the operator would upload it (pdf, docx, txt, csv or xlsx)
  meta.json          facts about the file
  expected.json      the correct answers, written by a person
```

## meta.json

| Field         | Meaning                                                                      |
| ------------- | ---------------------------------------------------------------------------- |
| `filename`    | The original file name, with its extension, as the operator would upload it. |
| `captured_at` | The date you got the file, `YYYY-MM-DD`.                                     |
| `products`    | The operator's active products (list below).                                 |
| `vertical`    | Optional. Spreadsheets only: the product to use when the sheet has no one.   |
| `notes`       | Free text: where the file came from, anything unusual.                       |

`products` holds any of `sports_betting`, `casino`, `live_casino`, `poker`, `bingo`. `vertical` is
one of `sports`, `casino`, `live_casino`, `poker`, `bingo`, `virtuals`, `multi`. The loader refuses a
`vertical` on a file that is not a spreadsheet.

Example:

```json
{
  "filename": "Welcome offers Nov.xlsx",
  "captured_at": "2026-11-27",
  "products": ["casino", "live_casino"],
  "vertical": "casino",
  "notes": "From the operator's partner portal. Header is on row 3."
}
```

## expected.json

The same format as the item-page fixtures in `fixtures/<domain>-<date>/expected.json`:
`human_count`, `"page": "item"`, and the list of `promotions` you counted in the document. The loader
rejects any other `page` value.

### Spreadsheets (csv, xlsx)

- Code reads a spreadsheet with no model. It gives no logic answers, so leave `logic` empty (`{}`) on
  every component.
- The corpus test compares every promotion, its components in order, and every field value with
  `expected.json`. They must be equal.
- `raw_text` is not compared. Code builds it from the sheet rows, so write any short text. The test
  only checks that the real one is not empty and names its rows.

### PDF, DOCX and TXT

- The model reads these, so `expected.json` holds the full answers, like an item page.
- Every line of a promotion's `raw_text` must be a whole line of the text extracted from the
  document. The offline test checks that.
- Copy `raw_text` lines from the output of

  ```
  pnpm documents:text fixtures/documents/<name>/document.pdf
  ```

  Do not copy them from a PDF viewer. A viewer joins and re-wraps lines in its own way. Only the
  `pnpm documents:text` output shows the exact lines the parser sees. Each output line looks like
  `L12 p2 L5 | the text`: the line number in the parser's text, then where the line is in the
  file, then the text after the `|`. The place in the file is:

  | Format | Place      | Meaning                                                          |
  | ------ | ---------- | ---------------------------------------------------------------- |
  | PDF    | `p2 L5`    | page 2, line 5 of that page (empty lines not counted)           |
  | TXT    | `L12`      | line 12 of the file (empty lines counted, as an editor shows it) |
  | DOCX   | `¶3`       | paragraph 3                                                      |

  PDF and TXT keep every line of the file as its own line. DOCX gives one line per paragraph.

## Commands

| Command                                        | What it does                                              |
| ---------------------------------------------- | --------------------------------------------------------- |
| `pnpm documents:text <file>`                   | Prints the text lines of a document, or the columns found |
| `pnpm test:corpus`                             | Offline test of all fixtures. Passes with zero fixtures   |
| `pnpm exec tsx scripts/documents/cli.ts check` | Fails until one spreadsheet and one PDF fixture exist     |
| `pnpm documents:live`                          | Parses every PDF fixture through the model (see below)    |

`pnpm documents:live` costs money. Run it only when the owner says so. It is information only: it
prints numbers and never passes or fails. `--effort low|medium|high` sets the model effort; any
other value stops with an error.

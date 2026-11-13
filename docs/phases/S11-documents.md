# S11 — Document parsing

**Owner:** agent · **Depends on:** S03 · **Blocks:** —

In V1 scope (decision 5), entirely off the risk path. Sequenced late for that reason. Same output shape as web parsing, genuinely different extraction work.

## Read first
- `docs/01-v1-specification.html` stages 03 and 08
- `docs/02-promotion-taxonomy.html` — the output shape does not change

## Order inside the phase
1. **CSV and XLSX** — structured, cheap, deterministic. A promotions spreadsheet is close to a field mapping
2. **TXT, DOCX** — prose, model extraction, same as HTML
3. **PDF** — hardest. A 40-page terms document has almost nothing structurally in common with a promotions page

## Tasks
- [ ] One entry point, format detected from content and not from the file extension alone
- [ ] CSV/XLSX: header detection, column-to-field mapping, a preview of the mapping for the user to correct
- [ ] PDF/DOCX/TXT: text extraction, then the same extraction path as HTML
- [ ] Uploads join the same parse pipeline and appear in the same progress screen alongside scanned pages
- [ ] `raw_text` still mandatory — traceable to the source cell, paragraph or page
- [ ] Same validation gate. A document source may not bypass it

## Tests owed
- **corpus:** hand-written `expected.json` for a spreadsheet fixture and a terms-PDF fixture, added to the corpus by a human
- **unit:** a spreadsheet with headers in the wrong row is still mapped, or fails loudly — never silently mis-mapped
- **unit:** `raw_text` for a spreadsheet row points at that row; for a PDF, at the extracted paragraph
- **unit:** a scanned image-only PDF fails with a clear message rather than returning nothing that looks like success
- **unit:** an uploaded document produces promotions indistinguishable in shape from scanned ones

## Acceptance
```
pnpm verify:s11
```

## Stop if
- Document fixtures with ground truth do not exist. Same rule as G1 — do not write the answer key yourself

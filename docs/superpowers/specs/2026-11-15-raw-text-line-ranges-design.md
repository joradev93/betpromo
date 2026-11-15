# raw_text by line ranges — design (short)

**Status:** approved by the owner, 2026-11-15. Changes the parser's item mode
(S03). No locked spec changes: CLAUDE.md rule 3, `docs/logic-taxonomy.md` 2.1 and the S03
acceptance stay as they are.

## Intent

In item mode the model copies each promotion's `raw_text` into its answer, word for word. On a
long page this answer is most of the output:

- `totogaming.am-2026-11-14-6` (Toto League) has one promotion whose `raw_text` is 81,211
  characters (58,096 Armenian letters, 1,283 lines) — roughly 35–50k output tokens against
  `MAX_OUTPUT_TOKENS` 64,000.
- When an answer is cut off, the parser halves the page (up to three times). That works for a page
  with many promotions; a page with **one** large promotion becomes two half promotions, each with
  part of the text, and `mergePromotions` keeps both.
- Copying is paid as output tokens ($20 per million on Opus 5.5). The 46 item pages hold 256,554
  characters of `raw_text`, all paid for again on every run.

The model does not need to write the text: it only needs to say **where** the promotion's text is.
Code can copy it from the page, verbatim by construction.

## Decisions

1. **Numbered page text (item mode only).** The user message gives every line of the reduced page
   text a global line number (`12| text`). List mode is unchanged: it returns short names only.
2. **Ranges instead of text.** In the model's answer `raw_text` is replaced by
   `raw_lines: [{ "from": n, "to": m }, …]` — inclusive line ranges, in page order. Gaps between
   ranges let the model leave out lines of other content (image lines, button labels, another
   promotion's block). Evidence is still copied as exact words (short phrases).
3. **Code builds `raw_text`.** The gate checks the ranges (whole numbers, `from ≤ to`, inside the
   page, not overlapping; ranges given out of order are sorted, never rejected for that), then
   joins the lines of the ranges with their `#`/`- ` markers removed and nothing reworded. From
   there `ParsedPromotion.raw_text` and every later check (evidence in `raw_text` outside name
   lines, domain schema, salvage) are unchanged. Bad ranges are a rejection with a repair message,
   like any other gate failure.
4. **Line numbers are not words.** The rules say evidence never includes the `12| ` prefix; an
   evidence phrase that is not in the built `raw_text` is rejected as today, and the repair message
   says the evidence or the ranges are wrong.
5. **Chunks keep global numbers.** The page is numbered once, then split; every chunk keeps the
   numbers of the whole page, so ranges from different chunks never collide and merging is
   unchanged.
6. **Toto League stays in acceptance.** With ranges its answer is a few hundred tokens; it remains
   the honest test of the longest item page. Truncation stays gated as before.
7. **Instructions change**, so `instructionsHash()` changes and the recordings are stale — they are
   stale already (rule 2.4); the next acceptance run re-parses everything.

## Consequences

- No item answer is near the output limit; halving remains only for very long multi-promotion
  pages.
- `raw_text` can no longer contain a copying error, reworded or reordered line; `inOrder` and the
  "raw_text lines not found on the page" rejection become a safety check that should never fire.
- The run gets cheaper (most item-page output tokens disappear); the estimate is redone before the
  run is approved. Input grows by a few tokens per line (about 4k tokens for Toto League).
- New risk: a wrong range. It is caught when evidence falls outside the built `raw_text`; a range
  that is too wide but still holds the evidence is not caught (it only adds text, never a value).

## Approaches considered

| | Approach | Verdict |
|---|---|---|
| A | Keep copying; rely on halving | Rejected: breaks a one-promotion page into two half promotions |
| **B** | **Line ranges; code copies the text** | **Chosen**: small answer, verbatim by construction, cheaper |
| C | Anchor quotes (first and last words); code finds the span | Rejected: repeated phrases make the span ambiguous; no gaps |
| D | Raise `max_tokens` | Rejected: still pays for the copy, still risks copy errors, slower |
| E | Exclude Toto League from acceptance | Rejected: hides the problem the product will meet on real pages |

## Left to the builder

The exact line prefix, the repair-message wording, and test names. Tests first: the schema asks
for `raw_lines`, not `raw_text`; the gate builds `raw_text` from ranges; bad ranges are rejected;
evidence outside the ranges is rejected; chunks keep global numbers.

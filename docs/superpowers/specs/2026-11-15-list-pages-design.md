# List pages only find promotions — design (short)

**Status:** approved by the owner, 2026-11-15. Amends gate G10 (`docs/logic-taxonomy.md`) and the
S03 acceptance. The removal list was approved by the owner on 2026-11-15; this note fixes how.

## Intent

A list page (or a list endpoint) is only a way to find promotions. From a card the system keeps the
promotion's name (identity, display), its presence (new / removed) and, where the source gives it,
the link to its own page. Logic answers, amounts and terms come **only** from the promotion's own
page. Owner's words: a card must not "make any sense to our logic"; it gives "the promotion item
open way" and nothing else.

## Decisions

1. **Two page kinds.** Every fixture's `expected.json` states `"page": "list"` or `"page": "item"`.
   In the product, the S07 manifest knows the kind of each resource.
2. **List mode in the parser.** For a list page the model returns only the names of the promotions
   it finds (`{ "promotions": [{ "name": "…" }] }`), with the non-promotion rules (features, guides,
   apps are not promotions). No components, no logic questions, no value fields. The gate checks that
   every name is on the page. The result is a `ListedPromotion { name, url? }`, not a
   `ParsedPromotion` (rule 3, `raw_text`, applies to parsed promotions, i.e. item pages).
3. **Links.** The reduced page text has no links, so in S03 a listed promotion from a page has no
   `url`; the item-URL rule is S07's job (already in its task list). A list endpoint gives the link
   by its deterministic mapping (`terms_url` today), so endpoint entries carry `url`.
4. **List endpoints** use the same list mode on the mapped item text, only to drop non-promotions;
   name and link come from the mapping, never from the model.
5. **Item mode** is the current parser unchanged (four questions, evidence, value fields).
6. **Scoring.**
   - Item pages: row accuracy, field accuracy, evidence, `raw_text`, invented — the frozen G7/G10
     thresholds apply to item pages only.
   - List pages and list endpoints: promotions found / missing / extra, by name. **Reported, not
     gated** — a new gated threshold would need its own ratification.
   - Truncation (`vbet.com-2026-11-13` returns its full count) stays gated: it is a list-page check.
7. **Ground truth (D8 batch, approved with the list):** the 9 list fixtures keep `human_count` and
   one `{ "name" }` per promotion; their 69 answers, 76 component fields and 95 promotion fields are
   removed. The 22 item fixtures gain `"page": "item"` and are otherwise unchanged.
8. **Domain:** `needsItemPage` is removed (every listed promotion needs its own page). The row
   `unclassified` stays, for item pages whose text states too little.

## Consequences

- S03 logic is measured on 22 item pages, 32 components; 95% row accuracy allows one miss. More
  captured item pages make the measure fairer (S07 human task).
- All recordings become stale (new instructions); the next acceptance run re-parses everything.
  List mode output is short, so list pages cost less than today.
- Open question 1 from the final review (evidence made only of name words) still applies to item
  pages; questions 2 and 3 were card problems and fall away.

## Approaches considered

| | Approach | Verdict |
|---|---|---|
| A | Keep one parser output and ignore logic on list pages when scoring | Rejected: the model still spends tokens on card logic, and that logic could leak into the product |
| **B** | **A separate list mode that returns names only** | **Chosen**: nothing from a card can reach logic, and list pages get cheaper |
| C | No model on list pages: deterministic name extraction | Rejected for S03: there is no per-site rule yet (S07 learns them); the model is the generic fallback |

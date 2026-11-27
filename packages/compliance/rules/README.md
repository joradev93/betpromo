# Compliance rule data

Rules are data, not code (decisions 28 and 29). Each file holds rule records in the format of
`docs/compliance-rules.md` ("Rule record format"), validated by `src/rule.ts` when loaded.

| File | What |
|---|---|
| `ukgc.json` | The 12 UKGC rules of `docs/03-compliance-rules.html` |
| `mga.json` | The 11 MGA rules of `docs/03-compliance-rules.html` |
| `categories.json` | Which vertical falls into which regulated product category, per jurisdiction |

**Every regulatory rule is `status: pending`.** A pending rule is never evaluated and never shown
as a flag. It goes `active` only after a qualified gambling compliance professional signs it off
(gate G5, `docs/HUMAN-GATES.md`). An `active` rule must carry `verified_on` and `verified_by`.

The operator's own rules (`jurisdiction: internal`) use the same format. They are not stored
here: the operator supplies them, and they are passed to `loadRuleset({ internal })`.

## Notes for the compliance reviewer (G5)

Decisions taken by the owner on 2026-11-27 (S06 plan, `docs/superpowers/plans/2026-11-27-s06-compliance.md`),
and points where the encoded check is a literal reading that needs review:

- **Rule count.** The spec says 22 rules (UKGC 12, MGA 10) and 7 judgement rules. It lists 23
  (MGA lists 11: PPD-001 to PPD-003 and CC-001 to CC-008), of which 8 use a judgement template.
  All 23 are loaded. The kind of a rule follows its template.
- **UKGC-ADV-002** carries the badge "judgement" in both documents, but its template in
  `docs/03-compliance-rules.html` is `PROHIBITED_PHRASE`. Here the kind follows the template, so it
  runs as a mechanical phrase check; that is the only way the spec's "11 mechanical" count holds.
  The pattern `\bfree\b` also matches "free spins", "wager-free" and "risk-free". The check line
  names `min_deposit` and a qualifying stake (`qualifying_stake`) as the trigger; `deposit_required`
  is not used.
- **UKGC-BON-001** carries `basis: bonus` ("10x the value of the bonus"). A component whose
  wagering is stated on another basis, or on no basis, is not assessed. Per component or per
  offer is unresolved, so both readings are evaluated and a disagreement is not assessed. A
  component that states nothing about wagering is unknown: beside a 40x part the result is not
  assessed, not a breach, and beside a 30x part it is not assessed, not a pass.
- **UKGC-BON-002** counts the vertical of each component. A promotion in one vertical passes even
  when that vertical is unmapped (one vertical is at most one category). The qualifying activity
  ("Bet £5, …") is not a component vertical and is not counted. Live casino, poker, virtuals and `multi` are
  unmapped in `categories.json`; a promotion that needs one of them is not assessed.
- **UKGC-BON-003** runs only when UKGC-BON-002 is a breach, and gives its own soft result.
  It does not change the UKGC-BON-002 result.
- **UKGC-BON-006** has no source link in the spec. Its document is "derived from LCCP SRCP 5.1.1
  and CAP Code rule 8.17"; its url is the LCCP link. It has no `verified_on`.
- **UKGC-ADV-001** and **MGA-CC-001** say "where applicable". The check requires every listed
  field on every component (or, for a promotion field, on the promotion), so `min_odds` is
  required of casino components too, `min_deposit` of a no-deposit offer, and
  `new_customers_only` of an offer open to every customer. A wager-free statement
  (`is_wager_free`) counts as a stated wagering requirement.
- **UKGC-ADV-003** "unless the refund is full cash" is read as: no component returns the stake
  (`logic.effect = stake_back`) in cash (`logic.reward_form = cash`).
- **UKGC-ADV-004** "not buried in footers or small print" cannot be seen from a parsed
  promotion. The check is: a terms link is present and resolves.
- **MGA-CC-003** patterns use only words of the rule text and its check line: "consumer credit",
  "credit facility/facilities", "BNPL", "buy now pay later".
- **MGA-CC-008** applies "where space or time is limited". Whether a promotion is short-form is
  not known; the check is the same as for a terms link.
- **MGA severities** are our judgement, not the regulator's.

# Compliance rules — UKGC & MGA

**Status: research draft. NOT legal advice.** Assembled by reading published regulator
material, not by a qualified compliance professional. **Requires review before production
use.** Interpretation is where regulatory work actually lives.

Governing constraint: **if it can't be cited, it can't be flagged.**

---

## Structure — templates and values

Jurisdictions regulate the same things with different numbers. Check logic is written once as
a template; each jurisdiction supplies values plus a citation. **9 templates cover all 22
rules.** A third jurisdiction is mostly filling in values, not writing code.

| Template | Logic |
|---|---|
| `MAX_WAGERING` | `component.wagering_requirement > limit` |
| `SINGLE_PRODUCT` | distinct regulated categories across components > 1 |
| `REQUIRED_FIELD` | named field must be present and non-empty |
| `PROHIBITED_PHRASE` | `raw_text` matches a banned pattern in context |
| `CONDITIONAL_FIELD` | if field A present, field B must be too |
| `TERMS_REACHABLE` | `terms_url` present and resolves |
| `COPY_JUDGEMENT` | model evaluates copy against one supplied rule |
| `TERMS_JUDGEMENT` | model evaluates linked terms against one supplied rule |
| `PLATFORM_BEHAVIOUR` | not checkable from a promotions page |

### Rule record format

```
id · jurisdiction · template · value · applies_to · verticals · severity
text                (plain language)
document            (regulator document + section)
url                 (link)
effective_from      (when the rule started applying)
verified_on         (when we last checked it)
verified_by         (who)
status              active | superseded | pending
```

`effective_from`, `verified_on` and `verified_by` are easiest to omit and most important. The
UKGC 10x cap did not exist before 2026-01-19 — without an effective date, historic scans get
flagged wrongly.

### Three kinds of check

- **Mechanical (11)** — comparison against structured fields. No model. Free, instant,
  identical every run, unit-testable.
- **Judgement (7)** — model is handed *one* rule and asked whether the promotion breaches it.
  It never supplies a rule; it always returns the rule id.
- **Not observable (4)** — real rules a public promotions page cannot reveal. Kept in the set,
  shown as *not assessed*, never implied to have passed.

---

## UKGC — 12 rules

Two regimes. **LCCP** = licence conditions, enforced by the Gambling Commission, risks the
licence. **CAP Code** = advertising, enforced by the ASA.

### LCCP — Social Responsibility Code 5.1.1 "Rewards and Bonuses"

Rewritten under the 2023 *High stakes* white paper reforms. **In force 19 January 2026.**
Applies to new and existing customers, all channels, and free-to-play games.

| ID | Sev | Check | Rule |
|---|---|---|---|
| `UKGC-BON-001` | hard | mech | Wagering must not exceed **10x** the bonus value. Applies to free bets, matched deposits and free spins. |
| `UKGC-BON-002` | hard | mech | An incentive must not include more than one product type — **betting, casino, bingo, lottery**. Applies to qualifying activity *and* reward. "Bet £5, get 20 free spins" is prohibited. *(SRCP 5.1.1(3b))* |
| `UKGC-BON-003` | soft | judge | Exception to 002: unrestricted bonus money the customer freely allocates is permitted, provided the operator does not steer or limit the choice. |
| `UKGC-BON-004` | hard | judge | Incentive value must not change if the qualifying activity is completed early. |
| `UKGC-BON-005` | hard | judge | Travel, accommodation and similar non-monetary benefits must not be tied to level of gambling. |
| `UKGC-BON-006` | soft | mech | Where wagering is stated, its basis must be stated (bonus / deposit+bonus / winnings). *Interpretation — needs review.* |

### CAP Code — advertising (ASA)

| ID | Sev | Check | Rule |
|---|---|---|---|
| `UKGC-ADV-001` | hard | mech | Significant conditions stated clearly and prominently in the ad: eligibility, deposit and wagering requirements, time limits, minimum odds or bet types. *(rule 8.17)* |
| `UKGC-ADV-002` | hard | judge | Must not describe an offer as "free" if the customer must risk their own money to qualify. |
| `UKGC-ADV-003` | soft | mech | "Risk-free" should be avoided unless the customer genuinely cannot lose money. |
| `UKGC-ADV-004` | hard | mech | Full terms easily accessible — typically one click, clear prominent link, not buried in footers. *(rule 8.17)* |
| `UKGC-ADV-005` | hard | judge | No strong appeal to under-18s, no targeting minors, no encouraging excessive participation or trivialising gambling. *(Section 16)* |
| `UKGC-ADV-006` | soft | judge | Significant conditions must appear up front, not only in linked terms. |

---

## MGA — 10 rules

> **Most important finding: MGA has no wagering requirement cap.** Nothing in the Player
> Protection Directive or the Commercial Communications Guidelines sets a maximum multiplier.
> A 40x bonus that breaches `UKGC-BON-001` outright is not, on its face, a numeric breach in
> Malta — it is assessed against the general unfairness prohibition in Article 6(1).
> **Do not copy the UK number across.**

Malta regulates promotions through **fairness and transparency**, not numeric limits.

### Player Protection Directive — Directive 2 of 2018 (V3, January 2023)

| ID | Sev | Check | Rule |
|---|---|---|---|
| `MGA-PPD-001` | hard | judge | No term, including promotional scheme terms, may be unfair under consumer protection law. *(Art. 6(1))* |
| `MGA-PPD-002` | hard | mech | Promotional terms readily available and accessible at all times, **including before registration**, in clear, legible, intelligible language. *(Art. 6(2))* |
| `MGA-PPD-003` | soft | not obs | Material changes to promotional terms require advance notice and express player acceptance. *(Art. 6(3))* |

### Commercial Communications Committee Guidelines

| ID | Sev | Check | Rule |
|---|---|---|---|
| `MGA-CC-001` | hard | mech | All material information — expressly including **wagering and deposit requirements** — displayed with sufficient prominence. |
| `MGA-CC-002` | hard | judge | Offers must not be misleading and must be clear as to the extent of the commitment required. |
| `MGA-CC-003` | hard | mech | Must not reference instantly available consumer credit or any other means of providing credit. |
| `MGA-CC-004` | hard | not obs | Must not offer free spins, bonus credit or freebies when a player shows intention to stop gaming. |
| `MGA-CC-005` | hard | judge | Must not give false or untruthful information about chances of winning. |
| `MGA-CC-006` | soft | not obs | Players must be able to view progress toward fulfilling promotional requirements at all times. |
| `MGA-CC-007` | soft | not obs | Promotional terms expressly agreed before enrolment, accessible afterwards. |
| `MGA-CC-008` | soft | mech | Limited-space ads must carry as much material information as practical, full details no more than one click away. |

---

## Coverage honesty — product requirement

**Silence must never read as approval.**

- An operator holding **UKGC + Curaçao** must see Curaçao explicitly marked *not yet covered*.
- Rules marked **not observable** show as *not assessed*, with the reason.
- A promotion scanned **before a rule's effective date** must not be flagged against it.
- Every flag shows its **rule id and a working link**.

A clean compliance screen means "we found no breaches." Without coverage labelling it also
silently means "we didn't look" — opposite claims presented identically.

---

## The operator's own rules — free, ship this first

Same engine, same record format, no regulatory research and no lawyer:

```
id            ACME-INT-001
jurisdiction  internal
template      MAX_WAGERING
value         35
text          "We never exceed 35x wagering."
document      "Acme promotional policy v3"
verified_by   the customer
```

Zero additional build. The customer supplies the values, so authority and responsibility are
theirs. **It can go live before any regulatory rule is signed off.**

---

## Two findings that guessing would have got wrong

1. **The effective date.** A well-known industry news site gave *19 December 2025*. The
   Gambling Commission's own site and two law firms give *19 January 2026* — a one-month error
   in a rule that decides whether you tell a customer they are breaching their licence.
2. **MGA has no wagering cap.** Copying the UK's 10x across would have produced confident,
   cited-looking, wrong flags for every Maltese operator.

Both were found by checking primary sources rather than trusting the first plausible answer.

---

## Open questions

| Question | Detail |
|---|---|
| **Where does poker sit in UKGC's four categories?** | SRCP 5.1.1(3b) names betting, casino, bingo, lottery. Our taxonomy has poker as its own vertical. Changes whether a poker+casino package breaches the single-product rule. **Do not guess.** |
| **Live casino as a category** | Our taxonomy separates casino and live casino; UKGC appears to treat them as one. Mapping needs writing down. |
| **Exact SRCP 5.1.1 wording** | Obtain the verbatim consolidated LCCP text and check each rule word by word before launch. |
| **10x cap: per component or per offer?** | For a package with a 35x bonus and wager-free spins. The component model can express either. |
| **MGA severity levels** | Maltese obligations are principles, not numeric limits — hard-vs-soft here is our judgement, not the regulator's. |
| **Other jurisdictions** | Curaçao, Gibraltar, Isle of Man, Sweden not covered. Templates already exist. |

---

## Sources

**Primary**
- UKGC — Licence conditions and codes of practice (LCCP): https://www.gamblingcommission.gov.uk/licensees-and-businesses/lccp/online
- UKGC — Socially responsible incentives: what operators need to know: https://www.gamblingcommission.gov.uk/blog/post/socially-responsible-incentives-what-operators-need-to-know
- MGA — Directive 2 of 2018, Player Protection Directive: https://www.mga.org.mt/app/uploads/Directive-2-of-2018-Player-Protection-Directive.pdf
- MGA — Commercial Communications Committee Guidelines: https://www.mga.org.mt/app/uploads/Commercial-Communications-Committee-Guidelines-1.pdf
- ASA / CAP — Free bets and bonuses: https://www.asa.org.uk/advice-online/gambling-betting-and-gaming-free-bets-and-bonuses.html

**Law firm analysis**
- CMS — Ban on mixed-product gambling incentives: https://cms.law/en/gbr/legal-updates/ban-on-mixed-product-gambling-incentives-coming-into-force-soon
- Harris Hagan — In effect 19 January 2026: https://www.harrishagan.com/reminder-socially-responsible-incentives-come-into-effect-on-19-january-2026/

**Reference datasets** (jurisdiction/advertising data, *not* promotion mechanics)
- GamblingMaps.org API: https://gamblingmaps.org/api
- iGaming Regulatory Compliance Map: https://johnb.io/igaming-compliance

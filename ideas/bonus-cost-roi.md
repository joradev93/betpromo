## Idea: Estimated bonus cost & ROI on generated promotions

**Why**
Promotions and Bonus Managers are judged on bonus cost and ROI. Job postings ask
for this repeatedly ("ability to calculate bonus cost & ROI", "is the bonus
incremental or just extra spend?"). Today BetPromoAI generates an offer but gives
no sense of what it would cost, so the manager has to model it in Excel before
pitching it internally.

**What it does**
Every generated promotion (and optionally every parsed competitor promotion) gets
a rough cost estimate:
- Max liability per player (from max bonus, free bet value, cashback cap)
- Expected cost per player = max liability × expected take-up × expected
  completion (wagering / qualifying bet)
- Expected cost per 1,000 eligible players
- Simple break-even hint: required extra deposits/GGR per player to cover cost

**Inputs**
- Promotion fields already in the taxonomy: bonus %, max bonus, wagering
  multiplier, min odds, free bet value, cashback %, caps, eligible verticals
- Operator assumptions, set once in Settings, editable per promotion:
  average deposit, take-up rate, wagering completion rate, casino hold % /
  sportsbook margin
- Defaults by vertical when the operator hasn't set them, clearly labelled as
  defaults

**Honesty rules (per Design Brief §7a)**
- Always labelled "Estimate", never shown as a precise figure. Use ranges
  (low / mid / high), not one number
- Show every assumption next to the result, editable inline
- If a needed field is missing from the promotion, show "—" with a
  reason ("max bonus not stated"), never a zero or a guess
- Competitor cost estimates are clearly marked as based on our assumptions,
  not their real numbers

**Where in the UI**
- Single promotion view (screen 16): "Cost estimate" panel under the
  structured promotion, next to the compliance panel
- Generate results table (screen 15): an "Est. cost / player" column, sortable
- Compare view: optional cost column so managers can see "their offer is more
  generous on paper, but likely costs them X"

**Scope**
- Not in V1. Earliest after the parser and generate flow are stable
- V1 of this feature = static formulas per promotion type; no ML, no real
  player data
- Later: import the operator's real take-up/completion data (CSV) to replace
  the defaults

**Open questions**
- Which promotion types get formulas first? (Suggest: deposit match, free bet,
  cashback, odds boost)
- Where do default assumptions come from, and how do we justify them?
- Does the chat (screen 16) let the user ask "make this cheaper" and regenerate
  against a cost target?

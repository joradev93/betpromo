# S10a — Design system and honesty primitives

**Owner:** agent · **Depends on:** S00 · **Blocks:** S10b, S10c, S10d, S10e

No product screens in this phase. Every screen consumes what is built here, and honesty conventions retrofitted later are exactly how a green tick ends up on something that was never checked.

This is the one phase permitted to jump the queue if a human-gated phase is blocking.

## Read first
- `docs/design-brief.md` — **all of it**. §5 tokens, §7 components, §7a honesty conventions, §12 don'ts
- `docs/design-brief.md` §7a outranks visual preference. It is a product requirement

## Tasks
- [ ] Next.js app, Tailwind configured with the §5 tokens **as the only source of colour**. No literal hex in components
- [ ] shadcn/ui installed and re-tokenised. Customise tokens, do not rebuild primitives
- [ ] Layout shell: top bar 48, sidebar 240 collapsing to 56, sub-header banner slot, content max-width 1440
- [ ] ⌘K command palette, Esc closes any overlay, logical tab order
- [ ] Skeletons. **Never a spinner on page load.** Spinner only inside a submitting button
- [ ] Below 1280: the desktop-only message, not a half-responsive layout

### Honesty primitives — each is a component, not a convention
- [ ] `<HistoricValue>` — renders an em-dash in `--text-disabled` with a 9–10px caption ("first scan") when there is no history. **Never a zero**
- [ ] `<NotAssessedRow>` — neutral row, grey dot, explicit wording, reason. Never a green tick, never omitted
- [ ] `<AbsentVertical>` — a small tertiary label ("no casino"). Never an empty circle
- [ ] `<ProvisionalMatch>` — "same, changed" default, provisional marking, inline confirm/reject
- [ ] `<DestructiveConfirm>` — names the specific counts destroyed. Destructive styling on confirm, never the default focus
- [ ] `<SoonBadge>` — 40% opacity, in position, no date
- [ ] A route rendering every primitive in every state, for review and for e2e

## Tests owed
- **unit:** `<HistoricValue>` with no history renders an em-dash and no digit. With history, the value
- **unit:** **the build fails if a numeric zero is rendered in a history-derived slot.** A lint rule plus a test
- **unit:** each §7a convention has exactly one component implementing it — assert no second implementation exists
- **unit:** a Tailwind config audit — no `box-shadow` used for elevation, no `backdrop-blur` anywhere, no border radius above 8px, no pill buttons, no colour literal outside the token file
- **unit:** vertical colours are never used for status, and status colours are never used for a vertical
- **e2e:** the primitives route renders every state; below 1280 the desktop-only message appears
- **e2e:** page load shows skeletons, never a spinner

## Acceptance
```
pnpm verify:s10a
```

## Stop if
- A design decision is not in the brief. Ask. Do not improvise product UI

# S10c — Generation screens, chat, export, settings

**Owner:** agent · **Depends on:** S10a, S09 · **Blocks:** S10e

The logic was proven headless in S09. This phase is the interface to it.

Screens: generate (13), single promotion + chat (13), export dialog (14), settings.

## Read first
- `docs/design-brief.md` §8 screens 15–18
- `docs/decisions.md` — decisions 31, 32, 33, 24, 25

## Tasks
- [ ] **Generate** — one button, a settings row above it (how many, which verticals, aggressive or conservative), result as a table like everything else in the product
- [ ] **Single promotion** — two columns: structured promotion with live compliance on the left, chat scoped to this offer on the right
- [ ] Compliance panel updates on every edit, visibly, while the reply is still being read
- [ ] **Export** — Copy config and Download live; Jira and Webhook rendered with `<SoonBadge>` at 40%, in position, and a click on a disabled option **recorded as a demand signal**
- [ ] **Settings** — product mix (raises the persistent re-scan banner), competitors (opens `<DestructiveConfirm>`), the operator's own compliance rules editor
- [ ] The own-rules editor matters more than it looks: internal rules are the compliance product at launch

## Tests owed
- **e2e:** all four states of each screen
- **e2e:** a chat edit updates the structured promotion on screen and the compliance panel changes state
- **e2e:** requesting 40x wagering against a 35x internal rule turns that rule red
- **e2e:** changing the product mix raises the banner, and it survives navigation until the re-scan runs
- **e2e:** removing a competitor names the exact counts and the history start date, and the destructive button is not the default focus
- **e2e:** disabled export options render at 40% with a soon badge and record the click
- **unit:** no chat reply is ever stored as the promotion's content

## Acceptance
```
pnpm verify:s10c
```

# S12 — Alerts in production

**Owner:** agent · **Depends on:** S05, S08b, S10b · **Blocks:** S13

The renderer and the significance policy already exist and were judged by a human in S05. This phase wires them to real scans and real delivery.

## Read first
- `docs/01-v1-specification.html` stages 15, 16, 17
- `docs/decisions.md` — decisions 39, 40
- `docs/promotion-identity.md` § ambiguous matches

## Tasks
- [ ] Scheduler wired to the fetcher and to the diff engine
- [ ] Email delivery: sender, deliverability, per-user notification preferences, unsubscribe
- [ ] The S05 renderer driven by real change sets
- [ ] **Ambiguous matches inline on the change item** — provisional, confirm or reject, not a separate queue
- [ ] Both a confirmation and a rejection stored as anchors. The same pair is never queried twice
- [ ] **The alert never waits for an answer.** Send, then let the answer improve the next one
- [ ] Stale resources and re-reconnaissance surfaced on the dashboard, per resource
- [ ] In-app notifications alongside email. Jira and webhook stay disabled with `<SoonBadge>`

## Tests owed
- **integration:** a full run over 3 fixture competitors produces one email per operator with the correct new / changed / expired sets
- **integration:** an incomplete scan produces an email with **no expired section at all**, not an empty one
- **e2e:** an ambiguous match renders provisional with inline confirm and reject
- **integration:** a rejection is stored and the same pair is never re-queried — assert on the second run
- **integration:** the email is sent without waiting for any answer
- **unit:** notification preferences are honoured; an unsubscribed user gets nothing
- **e2e:** a stale resource shows on the dashboard with a re-reconnaissance action

## Acceptance
```
pnpm verify:s12
```

## Stop if
- Real overnight runs from S08 have not happened. This phase can be built against fixtures, but it cannot be called done on fixtures alone

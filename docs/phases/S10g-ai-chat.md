# S10g — Real AI chat

> **Owner decisions, 2026-12-01** (C1–C10, `docs/superpowers/specs/2026-12-01-ai-chat-design.md`).
> - Claude Sonnet 5.5 (`CHAT_MODEL`) answers the chat on `/generate/[id]`; the reply streams.
> - While a turn runs, a list of steps in plain words is always shown; the summarized reasoning opens on a click inside the same block. A stored answer shows "Worked for N s" with its steps closed.
> - UI from AI Elements, restyled to the BetPromo design; a turning loader marks a running chat step only (C5, `docs/decisions.md`).
> - The official Anthropic SDK on the web server, our own Server-Sent Events stream and our own client hook (approach A). The web server reads `ANTHROPIC_API_KEY`, server side only (C8).
> - Honesty by the prompt and by a code check after each reply: a rule id not in the ruleset gets a notice; a draft carries a fixed line (C9).
> - Chat spend has its own limits, apart from the scan limit (C10): $5 a day, $50 a month. Past a limit, or with no key, the rule-based chat answers and the screen says so.
> - Decision 32 holds: the only write to a promotion is a typed `Patch` through `applyPatch`, checked again at once. Reply, reasoning and drafts are never promotion content.
>
> Spec: `docs/superpowers/specs/2026-12-01-ai-chat-design.md` · Plan: `docs/superpowers/plans/2026-12-01-ai-chat.md`

**Owner:** agent (the first live turn is the owner's own click) · **Depends on:** S10c · **Blocks:** nothing

Screen: `/generate/[id]` (the chat panel on the right): the steps of the turn on its way, the reply streaming in as markdown, drafts as their own blocks with Copy, notices above the input, and Send that becomes Stop while a turn runs.

## Read first
- The spec above, §1 (architecture), §2 (context), §3 (tools), §5 (writes), §6 (stream), §6a (honesty check), §7 (limits), §8 (UI), §9 (tests)
- `docs/decisions.md` — 31, 32, C5
- `docs/design-brief.md` §7a (honesty conventions), screen 16
- `docs/phases/S10c-generation-screens.md` — the screen this phase changes

## Tasks
- [x] `CHAT_MODEL` in `packages/domain/src/models.ts`; migration `0014_ai_chat.sql` (message steps, reasoning, drafts, notices, status, model; `ai_calls`); the web server copies `ANTHROPIC_API_KEY` from the root `.env`
- [x] Stream event and model port types (`packages/generation/src/agent/events.ts`, `model.ts`); the scripted model (`fake-model.ts`)
- [x] Strict tools `propose_change`, `check_change`, `draft_text` (`tools.ts`): `patchSchema` and `applyPatch` on every input (2026-12-04: the change tools are sent without strict mode since the level operations made their grammar too large for the API; `parseToolInput` holds their input to the schema)
- [x] Context builder (`context.ts`): stable system parts first, same-line competitor promotions only, active verticals only, the last 40 messages
- [x] Honesty check (`honesty.ts`): unknown rule ids in reply, reasoning and drafts get a notice
- [x] Agent loop (`loop.ts`): at most 6 model calls a turn; refusal, `max_tokens`, abort and failure paths; one merged patch
- [x] Spend guard (`apps/web/src/server/ai/chat-budget.ts`): worst case reserved before each call, settled after; day and month limits; notice at 80%. Anthropic adapter (`anthropic-chat-model.ts`, `server-only`); SSE encoder (`sse.ts`)
- [x] Store writes and the route `POST /api/generate/[id]/chat` (thin; the turn is `runChatTurn` in `apps/web/src/server/ai/chat-turn.ts`); the rule-based chat answers without a model or past a limit
- [x] AI Elements (`apps/web/src/components/ai-elements/`), restyled to the tokens; the spinner guard allows a loader on a running step only
- [x] Client hook (`use-chat-stream.ts`) and the chat panel; the screen is read again after every turn, Stop included
- [x] E2e suite on the scripted model; `pnpm verify:s10g`

## Tests owed
- **unit:** context builder (system parts byte-identical across turns; same-line competitor promotions only; active verticals only; the promotion block after the history); agent loop on a scripted `ChatModel` (`propose_change` through `applyPatch` and compliance; an invalid patch refused and nothing written; `check_change` writes nothing; the 6-call cap; refusal, `max_tokens` and abort; reply text never stored as promotion content); honesty check (unknown id gets the notice, known id none, reasoning checked, a draft gets the fixed line); spend guard (worst-case reservation, chat and scan spend counted apart, day and month limits, fallback to rules, notice at 80%); SSE encode and decode; the client stream (events in order, abort); no model id outside `models.ts`; no spinner outside a running step
- **integration:** the chat turn with the scripted model (event order, database writes, `ai_calls` rows, version conflict refused); the spend guard on the database; migration `0014`
- **e2e** (`e2e/s10g/ai-chat.spec.ts`, project `chromium`, the main e2e server with `BETPROMO_E2E_FAKE_CHAT=1`): a message shows "Working…" and its steps, the reply streams "Done.", the wagering value on the card shows 40x and the compliance panel changes (a 35x own rule turns to a breach), the reply is not in the stored promotion, every model call is reserved and settled; after a reload the answer shows "Worked for N s" with its steps closed, and the steps and the reasoning open on a click; Stop while a turn runs turns Send back, shows the stored chat once and leaves the input usable; near the day limit the screen warns, and at the limit the rule-based chat answers with its notice and no model call
- The S10c generate suite runs again on the same server (`e2e/s10c`): its chat tests now meet the scripted model; the ones that need another edit or a drafted text reach the rule-based chat through the day limit, as the product does
- No test calls the Claude API. The scripted model is selected only by `BETPROMO_E2E_FAKE_CHAT=1`, which only `playwright.config.ts` sets; every e2e web server runs with `ANTHROPIC_API_KEY` empty

## Acceptance
```
pnpm verify:s10g
```

The first live turn (a real model answer) is not part of `verify`: it is the owner's own click on `/generate/[id]` with `ANTHROPIC_API_KEY` in the root `.env`.

## Stop if
- Any step, test or script would call the paid API — the e2e and every test use the scripted model.
- A reply, the reasoning or a draft would be written into the promotion (decision 32), or a change would bypass `applyPatch`.
- A limit would be passed, or a rule, citation or "passed" would be shown that did not come from the ruleset or a check (CLAUDE.md rules 1 and 7).

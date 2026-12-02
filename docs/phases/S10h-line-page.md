# S10h — Line page

> **Owner decisions, 2026-12-02** (`docs/superpowers/specs/2026-12-02-line-page-design.md`).
> - One page per comparison line, `/compare/[vertical]/[row]/[form]`, replaces the `/compare`
>   drawers and the `/generate` screens. Tabs: the operator's promotions on the line, one tab per
>   compared competitor, the line's draft. The AI chat is fixed on the right.
> - Every promotion shows **why it is on this line**: its logic answers with the evidence quotes.
> - The chat is about the whole line and is stored per line. It edits the line's draft, and creates
>   it only after a discussed change and the operator's yes (base: an own promotion on the line,
>   else a competitor promotion the operator picks; the generator only on a gap line). One draft per
>   line; never replaced without the operator asking.
> - `/compare` lists gap lines first (light red), then the rest (light green).
> - `/generate`, `/generate/[id]` and `/api/generate/[id]/chat` are removed; the stance moves to
>   Settings. Code left unused is removed in a later clean-up pass.
> - **Levels (owner decision after the second user test, "copy all levels")**: when a competitor
>   offer on the line states its values as levels (first, second, third deposit), the generated
>   draft copies every level, each value pitched by the stance against the same level. Limits, the
>   MAX_WAGERING repair and chat changes (`level` on a patch op) reach each level. A draft with no
>   value on a covered line never says that no competitor promotion is on the line.
> - This **supersedes decision 31** ("One place to generate", "One chat per promotion",
>   `docs/decisions.md`) for the screens. **Decision 32 holds**: the only write to a promotion is a
>   typed `Patch` through `applyPatch`, checked again at once.
>
> Spec: `docs/superpowers/specs/2026-12-02-line-page-design.md` · Plan: `docs/superpowers/plans/2026-12-02-line-page.md`

**Owner:** agent (the first live chat turn is the owner's own click) · **Depends on:** S10c, S10g · **Blocks:** nothing

## Read first
- The spec and the plan above
- `docs/phases/S10g-ai-chat.md` — the chat this phase re-aims at a line
- `docs/design-brief.md` §7a (honesty conventions)

## Tasks
- [x] Phase scaffolding: this file, the plan row, `pnpm verify:s10h`
- [x] Line key and line view (`apps/web/src/data/line-view.ts`)
- [x] "Why it is on this line" (`apps/web/src/components/promotion/line-reason.tsx`)
- [x] Line chat storage (migration `0015_line_page.sql`, `line-chat-store.ts`)
- [x] Drafts from a base (`packages/generation/src/base-draft.ts`)
- [x] Line-scoped agent and `create_draft`; `createChatDraft`
- [x] Line chat turn and `POST /api/lines/[vertical]/[row]/[form]/chat`
- [x] The line page
- [x] `/compare` order, tints and links
- [x] Stance in Settings
- [x] Sidebar toggle at the top, remembered
- [x] `/generate` pages and routes removed
- [x] E2e suites `e2e/s10h`; `pnpm verify:s10h`

## Acceptance
```
pnpm verify:s10h
```

## Stop if
- Any step, test or script would call the paid API — every test uses the scripted model.
- A reply, the reasoning or a draft text would be written into a promotion (decision 32), or a
  change would bypass `applyPatch`.
- The AI could create a draft with no discussed change, or a second draft for a line.
- A value would appear in a draft without a named source (CLAUDE.md rule 2).

# Line page: one page per comparison line, with the AI chat about the whole line

> **Owner decisions, 2026-12-02.** Agreed in conversation after the first usability test
> (`reports/user-test/2026-12-02-misho.md`) and the advisor review of it.
> This design **supersedes decision 31** ("One place to generate" / "One chat per promotion",
> `docs/decisions.md`) for the screens: generation and chat move from `/generate` to the comparison
> line. Decision 32 (the only write to a promotion is a typed `Patch` through `applyPatch`, checked
> again at once) **holds unchanged**. `docs/decisions.md` is locked for agents; the phase file of
> this work carries the owner decision, as S10g did.

## 1. Intent and the why

The owner does not understand what `/generate` is for. `/compare` already shows every line, and a
gap line already has a Generate button. `/generate` adds a second place that creates the same
drafts again: in the owner's database 14 drafts exist for 4 lines, and the usability tester lost an
edited draft because a new batch replaced it on `/compare`.

At the same time the owner wants to **work on one comparison line in one place**: see every
promotion on the line (own and each competitor's) in full, see **why** each one sits on that line,
see the line's draft, and **discuss the whole line with the AI**, including lines with no gap,
where the operator may want to improve its own offer.

So: one page per comparison line replaces both the `/compare` drawers and `/generate`.

## 2. Goals

1. **Line page** at `/compare/[vertical]/[row]/[form]` for every line `/compare` shows, gap or not.
2. **Tabs** on the left: `You (n)`, one tab per compared competitor (`<domain> (n)`), `Your draft`.
   The AI chat panel is fixed on the right and does not change when the tab changes.
3. Every promotion tab shows, per promotion: name, verticals, status, "Open on <site>", the
   **Why it is on this line** block, the **Whole offer** terms, the components with their stated
   fields, and the verbatim source text.
4. **Why it is on this line**: for each component that computes to this line, its logic answers
   (Qualifying activity, Earning condition, Benefit, Reward form) each with the exact evidence
   quote from the promotion's text. These answers are what `rowOf` and the reward form used, so they
   are the real reason. Components of the same promotion that sit on other lines are shown folded,
   labelled with their own line.
5. **Line chat**: one conversation per line, stored per line, shown every time the line page opens,
   whether or not a draft exists. The AI sees every promotion on the line (own and competitors') and
   the line's draft.
6. **The AI may edit the line's draft** with the existing tools (`propose_change`, `check_change`,
   `draft_text`, `list_promotions`, `get_promotion`).
7. **The AI may create the line's draft** (new tool), on gap and non-gap lines, **only after a
   discussed change**:
   - If the operator asks to generate with nothing discussed, the AI creates nothing and asks what
     to change.
   - Before it creates, the AI lists the changes in one short message and waits for the operator's
     yes.
   - On a non-gap line the base is **one of the operator's own promotions on the line**. With more
     than one, the AI asks which one.
   - On a line with **no own promotion** (a gap line, or a non-gap line such as a `not_stated` form
     line or a workspace with no own promotions yet), the base is a **competitor promotion on the
     line**, chosen by the operator (owner, 2026-12-02). On a gap line the deterministic
     generator's draft (what Generate makes) is also a valid base.
8. **One draft per line.** If the line has a draft, the AI edits it; it never creates a second one.
   Generate is offered only while the line has no draft (as `/compare` does today).
9. **Competitor-changed notice** on the line page when a competitor promotion on the line changed,
   or joined the line, after the draft was created: "Competitor offers on this line changed after
   your draft." No automatic regeneration and no "Generate again" button: the operator asks the AI
   to update the draft.
10. **`/compare` table**: gap rows first, then the other rows, keeping today's order inside each
    group. Gap rows have a light red background, the other rows a light green one. Clicking a row,
    or any promotion name in it, opens the line page. The drawers are gone.
11. **Remove `/generate`**: the routes `/generate`, `/generate/[id]` and `/api/generate/[id]/chat`, and
    the Generate item in the sidebar. Every link to `/generate/<id>` points to the line page of that
    draft's line instead.
12. **Sidebar**: the existing collapse (260px to 80px, icons only, 200ms width animation) stays.
    The toggle moves to the top of the sidebar and becomes easier to see. The choice is remembered
    in a cookie, so the sidebar stays collapsed after a reload.

## 3. Non-goals (this work)

- Deleting code that becomes unused after `/generate` goes (generate form, batch table, batch
  storage helpers, old chat route helpers). The owner will run a separate clean-up pass. This work
  removes **only the pages, the routes and the nav item**, and moves what the line page needs.
- Tiered (`levels`) deposit generation; the parser not reading `expiry_days`. Separate work.
- The landing page (`/` stays a 404 until S10e).
- Editing the operator's own promotions. The AI never changes them; they mirror the operator's site.
- Migrating old chat history. Messages stored per generated promotion stay in the database,
  untouched and unshown. Every line chat starts empty.
- Removing the duplicate drafts already stored. The line page shows the newest draft of the line
  (today's rule in `line-drafts.ts`).

## 4. Anti-goals (a failure even if it works)

- The AI creates a draft from a bare "generate" with nothing discussed.
- The AI writes a value with no source: every value of an AI-created draft is either copied from a
  named base promotion or set in the chat (CLAUDE.md rule 2).
- A draft is replaced or a second draft appears for a line without the operator asking.
- Anything that was not checked reads as passed (rule 7): a missing or stale compliance result shows
  as not checked, as today.
- Tech words in the UI (memory: no `.env`, no "worker", no vendor names).

## 5. Constraints

- CLAUDE.md non-negotiable rules 1–9; design brief §7a; light theme, desktop only, shadcn/ui,
  one `shadow-card`, no backdrop-blur, skeletons on load, AA contrast.
- Decision 32: every write is a typed `Patch` through `applyPatch`, then compliance runs again.
- Chat spend limits (C10): $5 a day, $50 a month, shared with today's chat; past a limit, or with no
  key, the rule-based chat answers and the screen says so (as today).
- Tests never call the paid API: the scripted model (`fake-model.ts`) drives every test.
- `/compare` honesty rules stay: absent ≠ not offered, em-dash rules, not placed promotions counted.
- Locked docs are not edited by agents; the owner decision lives in this doc and the phase file.

## 6. Approaches considered

| | A. Line chat (chosen) | B. Draft chat shown on the line page |
|---|---|---|
| Chat history | Stored per line (vertical, row, form) | Stored per draft, as today |
| Chat with no draft | Works on every line, including non-gap lines | None: non-gap lines have no draft, so no chat |
| AI context | Every promotion on the line + the draft | Needs own promotions added separately |
| Work | More: new storage, new chat endpoint, a create-draft tool | Less |

**Chosen: A** (owner, 2026-12-02). The owner wants to discuss and improve **own** promotions with
the AI, and own promotions sit mostly on non-gap lines, where B has no chat. A third option, a
full-screen drawer, was dropped: the owner asked for a separate page.

## 7. How it works (what the owner decided, and the agreed proposals)

### 7.1 Page layout

```
┌────────────────────────────────────────────────────────────┬──────────────────────┐
│ ← Compare                                                  │  AI chat             │
│ Reward for signing up · free spins   casino   [gap]        │  (history of this    │
│ You: not offered · totogaming.am: 1 promotion              │   line)              │
│ [competitor-changed notice, when it applies]               │                      │
│ [ You (0) ] [ totogaming.am (1) ] [ Your draft ]           │                      │
│ ─────────────────────────────────────────────              │                      │
│ <promotion card(s) of the selected tab>                    │  [ Your message ]    │
└────────────────────────────────────────────────────────────┴──────────────────────┘
```

- A tab with no promotion says so in plain words ("You have no promotion on this line"). An
  excluded competitor (no presence in this vertical, not scanned) keeps its honest label
  ("no casino", "not scanned") instead of an empty tab.
- The `Your draft` tab holds what `/generate/[id]` shows today on the left: values with their
  reasons, how it works, drafted terms, compliance, Export. With no draft: on a gap line the
  Generate button; on every line a line of text saying the AI can create one after you discuss a
  change (every line has a valid base: an own promotion, else a competitor promotion).
- The selected tab is in the URL (`?tab=you|<competitor id>|draft`), so a link can open a tab.
  The default tab is `draft` on a gap line and `you` otherwise.

### 7.2 Line chat

- One conversation per line. Same message shape as today (text, steps, reasoning summary, drafts,
  notices, status, patch, model).
- The context has today's parts plus: every own promotion on the line in full (with `raw_text`),
  every competitor promotion on the line in full, the line's draft with its reasons, origin and
  current compliance, and whether the draft exists at all.
- Tools: today's five, now aimed at the line's draft, plus `create_draft`.
  - `propose_change` / `check_change` with no draft: refused with a plain reason the model can
    relay ("This line has no draft yet").
  - `create_draft` input: the base (`own:<id>`, `competitor:<id>`, or `generator`), a `Patch` of
    the discussed changes (at least one op; an empty patch is refused), and a one-sentence summary.
    It is refused when the line already has a draft, when the base is not on this line,
    `generator` on a non-gap line, or `competitor:<id>` while an own promotion sits on the line
    (then the base must be an own promotion).
- The rule "only after a discussed change, and after the operator's yes" is held by the system
  prompt; the code holds what it can (non-empty patch, base on the line, one draft per line).
- Links the AI writes to a draft point to the line page, not `/generate/<id>`.

### 7.3 Drafts created by the AI

- Stored like every draft today (`generated_promotions` with a one-line batch), so `/compare`'s
  "Your draft", compliance and Export work unchanged.
- Values copied from the base carry a reason naming the base promotion and its party ("From your
  promotion …", "From totogaming.am · …"); values the patch set carry "You set this in the chat".
- Its origin records that the AI created it and from which base, apart from the generator's
  `gap` / `common` / `starter` origins.

- **What is copied from the base** (builder-check answer, agent's call): only the base's components
  that compute to this line, in an active vertical; never `name` (the draft is named like a
  generator draft, from the line), never `terms_url`, `starts_on`, `ends_on` or
  `country_restrictions` of a competitor base (they are the competitor's campaign facts; the
  operator sets them in the chat). From an own base, `currency`, `min_deposit` and
  `new_customers_only` are copied too. `raw_text` is rendered again from the fields, as for every
  draft; the base's verbatim text stays on its own promotion tab.
- **Limits and rules** (agent's call): `create_draft` runs the operator's generation limits and the
  mechanical rule repair after the patch, exactly as the generator does, so a copied competitor
  value never passes the operator's own limits. Those values carry today's `limit` / `rule`
  reasons, which name their source. The anti-goal reads: every value names its source (a base
  promotion, the chat, or a named limit or rule).

### 7.3a Competitor-changed notice (agent's call)

- Shown when a competitor promotion on the line changed, joined the line, or left it **after the
  draft's last update** (`updated_at`). Any later edit of the draft clears it: the operator worked on
  the draft with the notice in view.

### 7.3b A draft whose line `/compare` no longer shows (agent's call)

- The line page loads from the URL key (vertical, row, form) plus the stored drafts and chat, not
  only from the comparison table. A line with a draft or a chat but no promotions left on it still
  opens: its tabs show what is there, and the header says "This line is not on Compare now".
  A key that has no line, no draft and no chat is a 404. Old `/generate/<id>` links are not kept:
  the route is removed (goal 11), and links inside the app are rewritten.

### 7.4 `/compare`

- Order: gap lines first, then the rest; today's order inside each group.
- Row fill: light red for a gap line, light green otherwise. Two new tint tokens beside
  `--danger` / `--success`; body text on them must pass AA.
- Each row and each promotion name links to the line page. The Generate button on a gap row stays;
  after it makes the draft, the browser goes to the line page with the `draft` tab open.

### 7.5 Moved off `/generate`

- The **stance** control (conservative / aggressive) today lives in the generate form. It moves to
  `/settings`, next to the generation limits. Count and verticals of the batch form go away with it.
- Export moves to the `Your draft` tab.

## 8. Left to the builder

- Table and column names for the line chat; whether `ai_calls.feature` gets a new value or the line
  chat counts under the existing one (the limits must stay shared either way).
- The exact Reason and Origin shapes for AI-created drafts, as long as the screen can name the base
  promotion and the parser/compliance code keeps working.
- How "changed after the draft" is computed (from `promotion_changes` and `first_seen` of the line's
  competitor promotions), as long as it never fires for a line whose competitor promotions did not
  change.
- Component split and file layout of the line page; reuse of `PromotionDetail`, `PromotionFields`,
  the compliance panel, the chat panel and `use-chat-stream`.
- Tint values, within the design tokens and AA.
- Which existing e2e specs move to the line page and which are rewritten; S10c and S10g acceptance
  steps are updated to the new screens (owner decision), never weakened.
- A new phase row (`S10h`, "Line page") in `docs/05-execution-plan.md` with its own phase file and
  acceptance command.

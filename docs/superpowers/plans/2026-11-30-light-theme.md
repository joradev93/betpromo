# Light Theme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the dark theme of `apps/web` with one light theme in the Purity UI look, keeping every honesty and accessibility rule.

**Architecture:** Colours, radii and the one shadow live in `apps/web/src/styles/tokens.css`; components use role classes (`bg-surface`, `text-primary` …), so most screens change through token values. Guards (`tests/guards/*`) are rewritten to the new rules in the same change as the tokens and the docs, so rules and code never disagree. Then the shell, the primitives and a screen pass.

**Tech Stack:** Next.js 16, Tailwind v4 (`@theme`), shadcn/ui, Vitest, Playwright, lucide-react.

**Spec:** `docs/superpowers/specs/2026-11-30-light-theme-design.md`

## Global Constraints

- Token names stay; values per spec §7.1 exactly. New tokens: `--accent-text`, `--accent-strong`, `--radius-icon`, `--shadow-card`.
- `tokens.css` is the only file with colour literals and the only place `--shadow-card` is defined.
- Radii: `--radius-sm` 8px, `--radius-icon` 12px, `--radius-md` 15px, `--radius-lg` 20px. `rounded-full` stays banned.
- One shadow utility only: `shadow-card` = `0 3.5px 5.5px rgba(0,0,0,0.04)`. Never `backdrop-blur`.
- Text contrast ≥ 4.5:1 on `#FFFFFF`, `--bg-base`, `--bg-elevated`; semantic and vertical colours also on their own 12% tint. Focus outline ≥ 3:1 on the same three surfaces.
- Teal text uses `text-accent-text`; `text-accent` is refused. Fills keep `bg-accent` / `border-accent`.
- Weights: 700 allowed (h1, h2, KPI values, button labels); `font-extrabold`/`font-black` stay banned.
- Honesty conventions (design brief §7a) and every `CLAUDE.md` non-negotiable rule unchanged. No emoji in UI copy.
- **No commits.** The owner reviews the working tree; leave every change uncommitted (global rule).

## Review Focus

1. Skeletons on white cards must stay visible (`--bg-elevated` `#EDF2F7`, not near-white) — Task 5 test.
2. The grey "not checked" dot (`bg-disabled`) must still differ from the green done dot — Task 5 test on `StatusDot`.
3. A table row hovered or selected (`bg-elevated`) keeps every text colour readable — Task 1 contrast test covers `bg-elevated`.
4. The primary button's white label on `--accent-strong` keeps 4.5:1 — Task 1 contrast test pair.
5. The stepper's done tick and every inline link render in `text-accent-text`, never light teal — Task 2 guard refuses `text-accent`.

---

### Task 1: Tokens, contrast helper, token tests

**Files:**
- Create: `apps/web/src/styles/contrast.ts`
- Create: `apps/web/src/styles/contrast.unit.test.ts`
- Modify: `apps/web/src/styles/tokens.css`, `apps/web/src/styles/globals.css`
- Modify: `apps/web/src/styles/tokens.unit.test.ts`, `apps/web/src/styles/focus.unit.test.ts`

**Interfaces:**
- Produces: `parseColour(colour: string): Rgba`, `over(top: Rgba, under: Rgba): Rgba`, `contrastRatio(fg: string, bg: string): number` (fg may be `rgba(...)`; composited over bg) in `contrast.ts`. `type Rgba = readonly [number, number, number, number]`.
- Produces Tailwind classes: `bg-accent-strong`, `text-accent-text`, `rounded-icon`, `shadow-card`, `font-bold`.

- [ ] **Step 1: Move the colour helpers out of `focus.unit.test.ts` into `contrast.ts`** (same maths: WCAG relative luminance; `focus.unit.test.ts` imports them).
- [ ] **Step 2: Write `contrast.unit.test.ts`.** It reads `tokens.css` and asserts:

```ts
const SURFACES = ['--bg-surface', '--bg-base', '--bg-elevated'];
const TEXT = ['--text-primary', '--text-secondary', '--text-tertiary', '--accent-text',
  '--success', '--warning', '--danger', '--info', '--vertical-sports', '--vertical-casino',
  '--vertical-live-casino', '--vertical-poker', '--vertical-bingo'];
const TINTED = TEXT.slice(4); // semantic + vertical: also on their own 12% tint over white
it.each(TEXT.flatMap((t) => SURFACES.map((s) => [t, s])))('%s on %s ≥ 4.5', (t, s) =>
  expect(contrastRatio(token(t), token(s))).toBeGreaterThanOrEqual(4.5));
it.each(TINTED)('%s on its 12%% tint ≥ 4.5', (t) => { /* tint = over(rgba of t at 0.12, white) */ });
it('white on --accent-strong ≥ 4.5', () =>
  expect(contrastRatio('#FFFFFF', token('--accent-strong'))).toBeGreaterThanOrEqual(4.5));
it('poker is not the warning colour', () =>
  expect(token('--vertical-poker')).not.toBe(token('--warning')));
```

- [ ] **Step 3: Update `tokens.unit.test.ts` `BRIEF_TOKENS`** to the spec §7.1 values, plus `--accent-text`, `--accent-strong`, `--radius-sm: 8px`, `--radius-icon: 12px`, `--radius-md: 15px`, `--radius-lg: 20px`, `--shadow-card: 0 3.5px 5.5px rgba(0,0,0,0.04)`. Update `focus.unit.test.ts`: outline `--focus-outline` ≥ 3:1 on the three surfaces.
- [ ] **Step 4: Run** `pnpm exec vitest run --project unit apps/web/src/styles` — expect FAIL (old values).
- [ ] **Step 5: Write `tokens.css`** with spec §7.1 values; radii in the existing `@theme` block plus `--radius-icon`; add `@theme { --shadow-*: initial; --shadow-card: …; }`. In `globals.css`: `color-scheme: light`; map `--color-accent-text`, `--color-accent-strong` in `@theme inline`; add `--font-weight-bold: 700`. Header comments say "owner decision 2026-11-30, light theme".
- [ ] **Step 6: Run** the same command — expect PASS.

### Task 2: Guards and the `text-accent` migration

**Files:**
- Modify: `tests/guards/ui-source.ts`, `tests/guards/ui-design-audit.unit.test.ts`
- Modify: `tests/guards/ui-colour-roles.ts`, `tests/guards/ui-colour-roles.unit.test.ts`
- Modify: the 13 files using `text-accent` (`grep -rln "text-accent\b" apps/web/src`)

**Interfaces:**
- Produces: `radiusAllowed(value: string): boolean` (≤ 20px) replacing `radiusAtMost8px`.

- [ ] **Step 1: Update the audit test lists.** Still flagged: `shadow-md`, `shadow`, `box-shadow: 0 1px 2px`, `backdrop-blur-sm`, `rounded-full`, `rounded-[24px]`, `style={{ borderRadius: 24 }}`, `font-extrabold`, `font-weight: 900;`, all colour literals outside `tokens.css`. Still flagged too: `rounded-xl` (no Tailwind default radius exists; use the tokens). Now allowed: `shadow-card`, `rounded-icon`, `rounded-[12px]`, `rounded-[15px]`, `font-bold`, `font-weight: 700;`. Colour-roles test: `text-accent` flagged with reason "teal fill used as text; use text-accent-text"; `text-accent-text`, `bg-accent-strong` allowed.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit tests/guards` — expect FAIL.
- [ ] **Step 3: Change `ui-source.ts`:** shadow detector ignores `shadow-card` and the `--shadow-card` declaration in `tokens.css`; radius checks use `radiusAllowed` (≤ 20px); weight detector drops `bold`/`700`. `ui-colour-roles.ts`: `'accent-text': 'text'`, `'accent-strong': 'accent'`, and a refused set containing `text-accent`.
- [ ] **Step 4: Replace every `text-accent` with `text-accent-text`** (`hover:text-accent` too). Leave `bg-accent`, `border-accent`, `text-accent-hover` checked one by one: `text-accent-hover` becomes `hover:text-primary` or `text-accent-text` (pick per use).
- [ ] **Step 5: Run** `pnpm exec vitest run --project unit tests/guards && pnpm lint` — expect PASS.

### Task 3: Docs record the decision

**Files:**
- Modify: `CLAUDE.md` (Design constraints paragraph), `docs/design-brief.md` (§3 principle 4, §4, §5 tokens/typography/radii/elevation, §6, §7, §9 focus line, §12), `docs/decisions.md` (new section "Light theme (owner decision, 2026-11-30)" above "At least one competitor…")

- [ ] **Step 1:** Rewrite each named passage to the spec §6 table's "New rule"; brief §5 code block = spec §7.1 values (the token test mirrors it). Keep the change notes short ("Changed 30 November 2026 by the owner: …").
- [ ] **Step 2:** `grep -n "Dark theme\|light mode\|No 700\|Radii ≤ 8\|no shadows" CLAUDE.md docs/design-brief.md` — expect no rule left that contradicts the spec (historic change notes are fine).

### Task 4: Shell

**Files:**
- Modify: `apps/web/src/components/shell/sidebar.tsx`, `top-bar.tsx`, `sub-header-banner.tsx`, `app-shell.tsx`
- Test: `apps/web/src/components/shell/shell.unit.test.tsx`

- [ ] **Step 1: Replace the active-item test** (`marks the active item with a 2px left accent border`) with:

```ts
it('marks the active item as a white card with a teal icon tile', () => {
  const active = /<a[^>]*aria-current="page"[^>]*>[\s\S]*?<\/a>/.exec(expanded)?.[0] ?? '';
  expect(active).toContain('aria-label="Compare"');
  expect(active).toMatch(/bg-surface/);
  expect(active).toMatch(/shadow-card/);
  expect(active).toMatch(/rounded-icon[^"]*bg-accent|bg-accent[^"]*rounded-icon/);
});
it('collapses to 80px', () => expect(collapsed).toMatch(/\bw-20\b/));
```

- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web/src/components/shell` — FAIL.
- [ ] **Step 3: Implement spec §8.1.** Sidebar 260px (`w-[260px]`) / 80px, `bg-canvas`, no right border; item h-12 `rounded-md` px-3 `text-sm font-semibold`; tile `size-7.5 rounded-icon` (active `bg-accent text-on-accent`, inactive `bg-surface text-accent-text shadow-card`), icon 14px; soon items keep their badge. Top bar h-16 `bg-canvas` no border; project name `text-sm font-bold uppercase tracking-wide`; search 260px `rounded-md bg-surface border-default`, placed before bell/avatar on the right. Banner: `bg-surface rounded-md shadow-card` with the semantic left border.
- [ ] **Step 4: Run** the shell tests — PASS.

### Task 5: Primitives and cards

**Files:**
- Modify: `apps/web/src/components/ui/button.tsx`, `badge.tsx`, `dialog.tsx`, `command.tsx`, `skeleton.tsx`, `status-dot.tsx` (only if classes change)
- Modify: `apps/web/src/app/(auth)/auth-field.tsx`, `apps/web/src/app/(onboarding)/onboarding/fields.tsx` (inputs)
- Modify: `apps/web/src/app/(app)/dashboard/kpi-strip.tsx`
- Modify: every card (`grep -rln "rounded-md border border-subtle bg-surface" apps/web/src`)
- Test: `components/ui/button.unit.test.tsx`, `kpi-strip.unit.test.tsx`, `components/honesty/static-primitives.unit.test.tsx`

- [ ] **Step 1: Tests.** Button: primary has `bg-accent-strong text-on-accent font-bold uppercase`; secondary has `border-accent text-accent-text`. KPI: each tile renders one `svg` inside a `rounded-icon bg-accent` 44px box, labels unchanged, honesty notes unchanged. Skeleton renders `bg-elevated`. StatusDot: the neutral dot class differs from the success dot class (`bg-disabled` vs `bg-success`).
- [ ] **Step 2: Run** those tests — FAIL where classes are new.
- [ ] **Step 3: Implement spec §8.2–8.4.** Button sizes h-9/h-7/h-6, `text-xs font-bold uppercase tracking-wide`, ghost/destructive per spec. Inputs h-9 `rounded-sm bg-surface border-default`, focus `border-accent`. Dialog `rounded-lg shadow-card bg-overlay`, backdrop `bg-backdrop`, no blur. Cards: `rounded-md border border-subtle bg-surface` → `rounded-md bg-surface shadow-card` (keep `border-subtle` only on table row dividers). KPI per spec §8.2 (icons `Megaphone`, `Eye`, `Target`, `ShieldAlert`, `Activity`; tile 44px, icon 20px). h1/h2 use `font-bold`.
- [ ] **Step 4: Run** `pnpm test:unit && pnpm lint && pnpm typecheck` — PASS.

### Task 6: Screen pass and verification

**Files:** only what the pass shows broken.

- [ ] **Step 1:** `pnpm --filter @betpromo/web build`, run on a free port with the S10b default seed (`betpromo_e2e`), log in with the e2e account (`e2e/auth.setup.ts`).
- [ ] **Step 2:** Screenshot at 1440×900 every screen in spec §8.6: sign-in, sign-up, onboarding steps 1–5, create screen (working and done), dashboard, competitors, a competitor's page, compare, compliance, scan, scan/sources, extension, primitives. Fix anything unreadable, still dark, or where a state looks done that is not (§7a).
- [ ] **Step 3: Run** `pnpm verify:s10a`, `pnpm verify:s10b`, `pnpm verify:s10d` (port 3100 must be free — ask before stopping a preview). Expected: PASS. Fix only look-related failures; never change an honesty assertion. If an onboarding e2e still expects "Skip for now" or a zero-competitor project (owner decision 2026-11-30), update it to the new rule.
- [ ] **Step 4:** Show the owner the screenshots and the list of changed files. Do not commit.

# S10a — Design system and honesty primitives Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Next.js app in `apps/web` with the §5 tokens as the only colour source, re-tokenised shadcn/ui, the layout shell, and one component per §7a honesty convention, all rendered on a review route and pinned by unit, guard and e2e tests.

**Architecture:** Next.js App Router (`apps/web/src/app`), Tailwind v4 CSS-first theme generated from one token file (`src/styles/tokens.css`) with Tailwind's default palette switched off. Components live in `src/components/ui` (shadcn primitives, re-tokenised), `src/components/honesty` (the six §7a primitives) and `src/components/shell` (layout). Rules the eye cannot be trusted with are guard tests in `tests/guards/` plus one custom ESLint rule.

**Tech Stack:** Next.js 16, React 19, Tailwind CSS 4, shadcn/ui (CLI 4.x, Radix), cmdk, lucide-react, `@fontsource-variable/inter` + `geist` (mono) through `next/font/local`, Vitest 3 (`renderToStaticMarkup`, node env), Playwright 1.56.1 (pinned, browsers already installed).

**Spec:** `docs/phases/S10a-design-system.md`, with `docs/design-brief.md` §5, §6, §7, §7a, §9, §10, §12 and the spec examples in `docs/01-v1-specification.html` (stages 02, 04, 09, 12, 14).

## Global Constraints

- Dark theme only; desktop only, min-width 1280. Below it, exactly: "BetPromoAI is built for desktop. Open on a larger screen to continue."
- Colours only from `src/styles/tokens.css` (§5 values verbatim). No hex/rgb/hsl/oklch literal and no Tailwind palette class (`zinc-800`, `red-500`, `black`, `white`) anywhere else under `apps/web/src`.
- Radii: `--radius-sm` 4px, `--radius-md` 6px, `--radius-lg` 8px (modals only). Nothing above 8px; no `rounded-full`, no pills.
- No `box-shadow`/`shadow-*`, no `backdrop-blur`/`backdrop-filter` (Ruling R3).
- Skeletons, never a spinner on page load; a spinner only inside a submitting button.
- Never a zero where history is missing: em-dash `—` in `--text-disabled` + 9–10px tertiary caption.
- No emoji in UI copy; icons Lucide 14px (12px small); weights 400/500/600, never 700.
- Every §7a convention has exactly one implementing component.
- Vertical colours never carry status; status colours never carry a vertical; a vertical colour is always paired with a text label.
- Motion: 150ms ease-out hover, 200ms drawers/modals. Focus: border colour change + 1px offset outline in `accent/40`, never `outline: none` without replacement.
- No network in unit tests. Model ids, compliance rules, fixtures untouched.

## Rulings (my calls — listed for the owner)

- **R1 Fonts offline.** "Inter Variable via next/font" is met with `next/font/local` over `@fontsource-variable/inter`'s woff2; mono is Geist Mono (`geist/font/mono`). `next/font/google` would need the network at build time.
- **R2 shadcn by CLI, then re-tokenised.** `components.json` is written first so `shadcn init/add` runs without prompts; generated classes that break the audit (shadows, blur, large radii, palette colours) are edited, primitives are not rebuilt.
- **R3 No shadows at all.** CLAUDE.md ("no shadows, no backdrop-blur") outranks the brief's "`shadow-black/40` for popovers and modals". Popovers and modals use `border-default` on `bg-overlay`.
- **R4 Colours the brief names but §5 does not tokenise** get tokens in `tokens.css`: `--on-accent: #000000` (primary button text, "text-black"), `--backdrop: rgba(0,0,0,0.6)` (modal backdrop, "bg-black/60").
- **R5 `virtuals` vertical** (in `VERTICALS`, absent from the brief's palette) is rendered **neutral like `multi`** until the owner picks a colour — no colour is invented. Open question Q1.
- **R6 ⌘K palette** holds navigation only: Dashboard, Competitors, Compare, Compliance, Generate, Settings. Ctrl+K on non-Mac.
- **R7 No product routes.** Sidebar items link to their future paths (`/dashboard`, `/competitors`, `/compare`, `/compliance`, `/generate`, `/settings`); those pages arrive in S10b–S10d. The only S10a page is `/primitives`.
- **R8 Zero guard in three layers:** the `HistoricValue` prop type cannot take a bare number (typecheck fails), the ESLint rule `betpromo/no-zero-fallback` rejects `?? 0`, `|| 0`, `? … : 0` and `{0}` in `apps/web/src`, and unit tests pin both.
- **R9 `/primitives?delay=<ms>`** (capped at 3000) waits before rendering so `loading.tsx` can be observed by e2e. Review route only.

## Review Focus

- Exactly 1279 vs 1280 px wide: the message at 1279, the shell at 1280 (e2e, Task 10).
- `HistoricValue` with history whose value is `0` renders `0` — zero is true once history exists; only missing history is a dash (unit, Task 4).
- Ctrl+K opens the palette as well as ⌘K, and Esc closes it and any open dialog (e2e, Task 10).
- In `DestructiveConfirm` the initial focus is Cancel, so Enter right after opening does not destroy anything (e2e, Task 10).
- With the sidebar collapsed to 56px, every nav item keeps an accessible name (unit, Task 8).

---

### Task 1: Next.js app, tokens and theme

**Files:**
- Create: `apps/web/next.config.ts`, `apps/web/postcss.config.mjs`, `apps/web/src/styles/tokens.css`, `apps/web/src/styles/globals.css`, `apps/web/src/app/layout.tsx`, `apps/web/src/fonts.ts`, `apps/web/src/lib/cn.ts`
- Modify: `apps/web/package.json` (deps, scripts `dev`/`build`/`start`/`typecheck`; drop `exports`), `apps/web/tsconfig.json`, delete `apps/web/src/index.ts`, `vitest.config.ts` (unit include `**/*.unit.test.{ts,tsx}`, `esbuild.jsx: 'automatic'`), `eslint.config.ts` (ignore `apps/web/next-env.d.ts`)
- Test: `apps/web/src/styles/tokens.unit.test.ts`

**Interfaces:**
- Produces: CSS custom properties exactly as §5 (names kept: `--bg-base` … `--info`, `--radius-sm|md|lg`), plus `--vertical-sports|casino|live-casino|poker|bingo`, `--on-accent`, `--backdrop`. Tailwind theme names: `bg-base|surface|elevated|overlay`, `border-subtle|default|strong`, `text-primary|secondary|tertiary|disabled`, `accent`, `accent-hover`, `accent-muted`, `success|warning|danger|info`, `vertical-sports|casino|live-casino|poker|bingo`, `on-accent`, `backdrop`; radii `rounded-sm|md|lg`. `cn(...classes): string` (clsx + tailwind-merge).

- [ ] **Step 1: Write the failing test** — `tokens.unit.test.ts` parses `tokens.css` and asserts every §5 name/value pair verbatim, e.g. `--bg-base: #0A0A0B`, `--border-subtle: rgba(255,255,255,0.06)`, `--accent-primary: #3DD68C`, `--warning: #F5A524`, `--danger: #F43F5E`, `--info: #3B82F6`, the five vertical colours (`sports #3DD68C`, `casino #A78BFA`, `live_casino #22D3EE`, `poker #F5A524`, `bingo #F43F5E`), radii `4px/6px/8px`; and that `globals.css` contains `--color-*: initial` (default palette off).
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit apps/web` → FAIL (file missing).
- [ ] **Step 3: Implement** the app: install pinned `next react react-dom tailwindcss @tailwindcss/postcss clsx tailwind-merge class-variance-authority lucide-react @fontsource-variable/inter geist tw-animate-css` (+ `@types/react @types/react-dom`); `tokens.css` holds the only colour literals; `globals.css` imports tailwind + tokens, `@theme` maps tokens to the names above with `--color-*: initial`, sets `body { background: var(--bg-base); color: var(--text-primary) }`, global `:focus-visible` outline (1px, offset 1px, accent at 40%), and the 150ms/200ms motion tokens; root layout sets `<html lang="en" class="dark">` with the two fonts.
- [ ] **Step 4: Run** the test → PASS; `pnpm --filter @betpromo/web build` → exits 0; `pnpm typecheck`, `pnpm lint` → exit 0.

### Task 2: Design audit guard

**Files:**
- Create: `tests/guards/ui-design-audit.unit.test.ts`, `tests/guards/ui-source.ts`

**Interfaces:**
- Produces: `uiSources(): { path: string; text: string }[]` (every `.ts/.tsx/.css` under `apps/web/src`, tests excluded), reused by Tasks 3, 7.

- [ ] **Step 1: Write the failing test** with a non-vacuity block (each detector flags a sample: `'shadow-md'`, `'box-shadow: 0 1px'`, `'backdrop-blur-sm'`, `'rounded-xl'`, `'rounded-full'`, `'rounded-[12px]'`, `'#fff'`, `'rgb(0 0 0)'`, `'bg-zinc-800'`, `'text-black'` → flagged; `'rounded-md'`, `'rounded-[3px]'`, `'bg-surface'` → not flagged), then the real scan: no offender in `uiSources()` except colour literals in `src/styles/tokens.css`.
- [ ] **Step 2: Run** `pnpm exec vitest run --project unit tests/guards/ui-design-audit` → FAIL (module missing).
- [ ] **Step 3: Implement** the detectors as regexes over class strings and CSS: `\bshadow(-|\b)`, `box-shadow`, `backdrop-(blur|filter)`, `rounded-(xl|2xl|3xl|full)\b`, `rounded-\[(\d+)px\]` with N > 8, `#[0-9a-fA-F]{3,8}\b`, `\b(rgba?|hsla?|oklch|oklab)\(`, Tailwind palette `\b(bg|text|border|ring|fill|stroke|from|to|via)-(black|white|(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b`.
- [ ] **Step 4: Run** → PASS.

### Task 3: shadcn/ui, Button with the only spinner

**Files:**
- Create: `apps/web/components.json`, `apps/web/src/components/ui/button.tsx`, `dialog.tsx`, `command.tsx` (via `shadcn add button dialog command`), `apps/web/src/components/ui/spinner.tsx`
- Test: `apps/web/src/components/ui/button.unit.test.tsx`, `tests/guards/ui-spinner.unit.test.ts`

**Interfaces:**
- Produces: `Button` props `{ variant?: 'primary'|'secondary'|'ghost'|'destructive'; size?: 'md'|'sm'|'xs' (h-8/h-7/h-6); submitting?: boolean } & ButtonHTMLAttributes`; `Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter, DialogClose` (Radix, re-tokenised: `bg-overlay border-default rounded-lg`, overlay `bg-backdrop`, max-w 480/640); `Command*` (cmdk). `Spinner` carries `data-spinner`.

- [ ] **Step 1: Write the failing tests** — button: primary renders `bg-accent text-on-accent rounded-sm`; destructive renders `border-danger/40 text-danger` and transparent bg; `submitting` renders `[data-spinner]`, sets `disabled` and `aria-busy="true"`; without `submitting` no `data-spinner`. Guard: `spinner.tsx` is imported only by `button.tsx`.
- [ ] **Step 2: Run** both → FAIL.
- [ ] **Step 3: Implement** — write `components.json` (style `new-york`, rsc, tsx, css `src/styles/globals.css`, aliases `@/components`, `@/lib/cn`), run `pnpm dlx shadcn@4.23.0 add button dialog command --yes`, then re-tokenise to the brief §7 (button padding `px-3 py-1.5 text-sm font-medium`, icons 14px) and to the audit; remove shadow/blur classes from dialog and command.
- [ ] **Step 4: Run** the tests and the Task 2 audit → PASS.

### Task 4: Badges, dots, verticals; HistoricValue and the zero guard

**Files:**
- Create: `apps/web/src/design/semantics.ts`, `apps/web/src/components/ui/badge.tsx`, `status-dot.tsx`, `vertical-badge.tsx`, `apps/web/src/components/honesty/historic-value.tsx`, `eslint-rules/no-zero-fallback.ts`, `eslint-rules/index.ts`
- Modify: `eslint.config.ts` (plugin `betpromo`, rule on `apps/web/src/**/*.{ts,tsx}`)
- Test: `apps/web/src/components/honesty/historic-value.unit.test.tsx`, `eslint-rules/no-zero-fallback.unit.test.ts`, `tests/guards/ui-semantics.unit.test.ts`

**Interfaces:**
- Consumes: `VERTICALS`, `Vertical` from `@betpromo/domain`.
- Produces: `STATUS = ['success','warning','danger','info'] as const`, `type Status`; `VERTICAL_CLASS: Record<Vertical, string>` (`multi` and `virtuals` → neutral `bg-elevated border border-subtle text-secondary`, R5); `VERTICAL_LABEL: Record<Vertical, string>` (`live_casino` → "live casino", `multi` → "multi"); `Badge` `{ variant: 'neutral'|'accent'|Status }`; `StatusDot` `{ status: Status | 'neutral'; label: string }` (6px, `rounded-[3px]`, `sr-only` label); `VerticalBadge` `{ vertical: Vertical }` (colour + text label). `type HistoricNumber = { readonly kind: 'value'; readonly value: number } | { readonly kind: 'none'; readonly reason: string }`; `HistoricValue` `{ value: HistoricNumber; format?: (n: number) => string }`, root `data-honesty="historic-value"`.

- [ ] **Step 1: Write the failing tests**
  - historic-value: `{kind:'none', reason:'first scan'}` → markup contains `—`, `first scan`, class `text-disabled`, a caption class `text-[10px] text-tertiary`, and **no digit** (`/\d/` fails on the visible text); `{kind:'value', value:12}` → `12`; `{kind:'value', value:0}` → `0` and no `—`; a `// @ts-expect-error` line passing `value={0}` (typecheck proves a bare number is rejected).
  - no-zero-fallback (ESLint `RuleTester`, typescript-eslint parser): invalid `a ?? 0`, `a || 0`, `a ?? '0'`, `ok ? n : 0`, `<b>{0}</b>`; valid `a ?? 1`, `i === 0`, `arr[0]`, `n - 0 > x`.
  - semantics: no class string is in both `VERTICAL_CLASS` values and the status classes; `vertical-*` theme names appear only in `semantics.ts`/`vertical-badge.tsx` (plus styles); `vertical-badge.tsx` uses no `success|warning|danger|info` class; every `Vertical` has a label.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** The rule reports a numeric/`'0'` literal as the right side of `??`/`||`, as a branch of a conditional, or as a JSX expression child.
- [ ] **Step 4: Run** the three tests, `pnpm lint`, `pnpm typecheck` → PASS.

### Task 5: NotAssessedRow, AbsentVertical, SoonBadge

**Files:**
- Create: `apps/web/src/components/honesty/not-assessed-row.tsx`, `absent-vertical.tsx`, `soon-badge.tsx`
- Test: `apps/web/src/components/honesty/static-primitives.unit.test.tsx`

**Interfaces:**
- Produces: `NotAssessedRow` `{ subject: string; reason: string }` → neutral row, `StatusDot status="neutral"`, text "Not assessed", the subject and reason, `data-honesty="not-assessed"`; `AbsentVertical` `{ vertical: Exclude<Vertical,'multi'> }` → `text-xs text-tertiary` "no casino" etc., `data-honesty="absent-vertical"`; `SoonBadge` `{ children: ReactNode }` → wrapper `opacity-40 aria-disabled="true"` around the option plus a neutral badge "soon", `data-honesty="soon"`.

- [ ] **Step 1: Write the failing tests** — NotAssessedRow(`subject: "Curaçao"`, `reason: "rules not yet covered"`) contains "Not assessed", "Curaçao", "rules not yet covered", a neutral dot, and no `success` class and no check icon (`lucide-check`); AbsentVertical(`casino`) is exactly "no casino", (`live_casino`) "no live casino", no empty-circle element; SoonBadge around "Open Jira ticket" has `opacity-40`, `aria-disabled="true"`, the word "soon", and no digit in the badge.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.

### Task 6: ProvisionalMatch and DestructiveConfirm

**Files:**
- Create: `apps/web/src/components/honesty/provisional-match.tsx`, `destructive-confirm.tsx`
- Test: `apps/web/src/components/honesty/interactive-primitives.unit.test.tsx`

**Interfaces:**
- Produces: `ProvisionalMatch` `{ children: ReactNode; decision?: 'confirmed'|'rejected'; onConfirm: () => void; onReject: () => void }` → undecided: label "Same, changed", badge "Provisional", inline buttons "Confirm" and "Reject"; decided: no "Provisional", text "Confirmed" or "Rejected"; `data-honesty="provisional"`. `DestructiveConfirm` `{ open: boolean; onOpenChange: (o: boolean) => void; title: string; description: string; counts: readonly { label: string; value: string }[]; confirmLabel: string; onConfirm: () => void }` → Dialog with the counts list, the sentence "It can't be undone.", Cancel (receives initial focus) and a destructive confirm button; `data-honesty="destructive-confirm"`.

- [ ] **Step 1: Write the failing tests** — ProvisionalMatch undecided shows "Same, changed", "Provisional", "Confirm", "Reject"; `decision="confirmed"` shows "Confirmed" and not "Provisional". DestructiveConfirm rendered `open` (spec example: title "Remove casumo.com?", description "This permanently deletes everything collected for this competitor.", counts Promotions tracked 11 · Changes recorded 23 · History since 14 Jun, confirm "Remove") shows every label and value and "It can't be undone."; the confirm button has the destructive variant classes; the Cancel button carries `data-autofocus`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (Cancel focused via `onOpenAutoFocus` + ref). **Step 4: Run** → PASS.

### Task 7: One implementation per §7a convention

**Files:**
- Create: `tests/guards/ui-honesty.unit.test.ts`

- [ ] **Step 1: Write the failing test** — a registry `{ 'historic-value': 'historic-value.tsx', 'not-assessed': …, 'absent-vertical': …, 'provisional': …, 'destructive-confirm': …, 'soon': … }`; asserts each `data-honesty` value appears in exactly its one file; parses each source with `ts.createSourceFile` and collects string literals, template parts and `JsxText`, then asserts outside the owner file: no `—` (historic-value), no `/not assessed/i`, no `/^no (sports|casino|live casino|poker|bingo|virtuals)$/`, no `/provisional/i`, no `/can.t be undone/i`, no `/^soon$/i`. Non-vacuity: each detector flags a sample source string. Comments are not scanned.
- [ ] **Step 2: Run** → FAIL before Tasks 4–6 exist? (They exist; run it with a planted sample to see the detector fire, then remove the sample.) **Step 3/4:** PASS on the real tree.

### Task 8: Layout shell, desktop gate, skeletons, ⌘K

**Files:**
- Create: `apps/web/src/components/shell/app-shell.tsx`, `top-bar.tsx`, `sidebar.tsx`, `nav.ts`, `sub-header-banner.tsx`, `desktop-only.tsx`, `command-palette.tsx`, `apps/web/src/components/ui/skeleton.tsx`
- Test: `apps/web/src/components/shell/shell.unit.test.tsx`

**Interfaces:**
- Produces: `NAV_ITEMS: readonly { label: string; href: string; icon: LucideIcon }[]` (R6/R7 order, Settings after a 1px divider); `AppShell` `{ projectName: string; avatarInitials: string; banner?: ReactNode; children: ReactNode }` (top bar 48, sidebar 240 ↔ 56 via a toggle button, content `max-w-[1440px]`); `SubHeaderBanner` `{ id: string; tone: Status; children: ReactNode; action: ReactNode }` (semantic left border, one line truncated, close button; dismissal kept in `sessionStorage` under `banner:<id>`); `DesktopOnly` `{ children }` (CSS: shell hidden below 1280, the exact message shown); `CommandPalette` (⌘K / Ctrl+K, items = `NAV_ITEMS`); `Skeleton` (`bg-elevated animate-pulse rounded-sm`, `data-skeleton`).

- [ ] **Step 1: Write the failing tests** — the shell markup has a 48px top bar (`h-12`), the sidebar `w-60` expanded and `w-14` collapsed, every nav item has `aria-label` equal to its label in both states, the active item has the 2px left accent border and `bg-elevated`, the bell's unread marker is an accent dot (no number badge), the search pill reads "⌘K"; DesktopOnly renders the exact message; NAV_ITEMS labels are exactly `Dashboard, Competitors, Compare, Compliance, Generate, Settings`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (client components where state is needed; banner reads `sessionStorage` in an effect). **Step 4: Run** → PASS.

### Task 9: Primitives review route

**Files:**
- Create: `apps/web/src/app/(app)/layout.tsx` (AppShell + DesktopOnly), `apps/web/src/app/(app)/primitives/page.tsx`, `loading.tsx`, `primitives-demo.tsx` (client: interactive states)

- [ ] **Step 1: Implement** one `<section data-testid="…">` per primitive showing every state: HistoricValue none/"first scan", value 0, value 12; NotAssessedRow (Curaçao, rules not yet covered); AbsentVertical for every non-multi vertical; ProvisionalMatch undecided/confirmed/rejected (live); DestructiveConfirm behind a "Remove casumo.com" button (spec counts); SoonBadge on "Open Jira ticket" and "Send webhook" next to live "Copy config" and "Download"; Button variants incl. `submitting`; Badges, StatusDots, VerticalBadges; Skeletons; a SubHeaderBanner with the spec copy ("You added Casino. Your competitors haven't been read for casino promotions yet — comparisons will be incomplete until they are." / "Re-scan all"). `page.tsx` awaits `?delay` (R9). `loading.tsx` renders Skeletons only.
- [ ] **Step 2: Run** `pnpm --filter @betpromo/web build` → exits 0; the Task 2 and Task 7 guards → PASS.

### Task 10: E2E suite and the S10a acceptance

**Files:**
- Create: `e2e/s10a-design-system.spec.ts`
- Modify: `playwright.config.ts` (`webServer`: build then `next start -p 3100`, `baseURL`), `scripts/verify/steps.ts` (S10a steps), `apps/web/package.json` scripts

- [ ] **Step 1: Write the e2e tests** — (1) `/primitives` shows every section's states (em-dash with "first scan", "Not assessed" without a tick, "no casino", Provisional, soon at 40% opacity); (2) at 1279×800 the desktop message is visible and the shell is not; at 1280×800 the reverse; (3) `/primitives?delay=1500`: `[data-skeleton]` visible and `[data-spinner]` count 0 while loading; after load, `[data-spinner]` exists only inside `button[aria-busy="true"]`; (4) Meta+K and Control+K open the palette, Escape closes it; (5) "Remove casumo.com" opens the dialog with Cancel focused, Enter closes it without confirming, Escape closes it; (6) top bar height 48, sidebar width 240 → toggle → 56 → toggle → 240; (7) Tab order: top-bar controls before sidebar links before main content.
- [ ] **Step 2: Run** `pnpm test:e2e` → all PASS (fix code, never the assertion).
- [ ] **Step 3: Add S10a steps** to `PHASE_STEPS`: typecheck, lint, format, browsers present, unit (`apps/web`, `eslint-rules`, `tests/guards`), web build, e2e (`pnpm exec playwright test e2e/s10a-design-system.spec.ts`).
- [ ] **Step 4: Run** `pnpm verify:s10a` → PASS, then `pnpm verify` → PASS (S00–S02; S03 stays blocked).
- [ ] **Step 5:** Flip S10a to `done` in `docs/05-execution-plan.md` and append the PROGRESS.md entry — only after Step 4 passes. No commit without the owner's approval.

## Open questions for the owner

- **Q1** Colour for the `virtuals` vertical: neutral like `multi` (R5, default), or a sixth vertical colour (the brief has none)?

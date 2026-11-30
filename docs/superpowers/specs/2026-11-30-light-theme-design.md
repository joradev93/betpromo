# Light theme — design

**Date:** 2026-11-30 · **Owner decision:** Jora, 2026-11-30 · **Status:** draft for approval

## 1. Intent

The owner finds the current dark interface too dark and does not like it. He picked a
reference: the free **Purity UI Dashboard** template (screenshots of its Dashboard, Tables,
Billing and Profile pages, shared in the session on 2026-11-30). He wants BetPromoAI to take
that template's **style and colours**: light grey page, white cards, teal accent, soft shadows,
large radii, teal icon tiles.

A throwaway draft of this look ran on 2026-11-30 (port 3102, demo data) and the owner approved
the direction ("Yes, write the design"). The draft is not the implementation; it is reverted
(tokens, globals, sidebar, top bar, button and KPI strip restored from a backup). The other
uncommitted changes in the working tree are separate onboarding work (sign-up link, password
toggle, required competitor, stepper, create screen, Scan in the sidebar) and stay.

## 2. Goals

1. Replace the dark theme with one light theme in the Purity look, on every screen.
2. Keep every rule that is not visual: the honesty conventions (design brief §7a), the
   non-negotiable rules in `CLAUDE.md`, desktop only (min-width 1280), skeletons not spinners.
3. Keep text readable: all body text passes WCAG AA (design brief §10 stays).
4. Keep the change mostly in tokens. Components already use role names (`bg-surface`,
   `text-primary`, `border-subtle`, `bg-accent` …); the colours live only in
   `apps/web/src/styles/tokens.css`.

## 3. Non-goals

- No dark mode and no theme switch. The dark theme is removed, not kept beside the light one.
- No new screens, no layout rework beyond the shell (sidebar, top bar) and card styling.
- No copy of the template's code, images, illustrations, avatars or brand. Only its visual
  language: colours, radii, shadows, spacing, the icon-tile pattern.
- No charts or dark navy chart cards (the template has them; BetPromoAI has no charts yet).
- No mobile or tablet layout.

## 4. Anti-goals (a failure even if it "looks right")

- Light grey text that the operator can barely read (the template's `#A0AEC0` on white is
  2.3:1).
- A green tick, a zero or a "done" look where the honesty rules forbid it, because a new
  component style made a state look finished.
- Colour as the only carrier of meaning (vertical badges keep their text label).

## 5. Approaches considered

| Approach | What it is | Why |
|---|---|---|
| A. Colours only | New token values, keep small radii, borders, no shadows | Fast, but does not look like the reference |
| **B. Full Purity look (chosen)** | A + large radii, soft card shadow, teal icon tiles, Purity sidebar and top bar, bold headings, uppercase buttons | The owner asked to "understand the styles", not only the colours |
| C. B plus a dark/light switch | Two themes | Every screen designed and tested twice; the owner chose to remove dark |

The owner picked **B, dark theme removed**.

## 6. Rules this changes (owner decision, 2026-11-30)

These locked rules are replaced. Each change is written into the named document.

| Rule today | New rule | Where it is written |
|---|---|---|
| "Dark theme only" (`CLAUDE.md`, design brief §5) | Light theme only | `CLAUDE.md` design constraints, brief §5 |
| "light mode" in the don'ts (brief §12) | Removed; "dark mode" is not built | brief §12 |
| Radii ≤ 8px, "rounded-xl or larger kills the aesthetic" | Radii 8 / 12 / 15 / 20 (§7.3) | `CLAUDE.md`, brief §5 |
| No shadows for elevation | One soft card shadow token (§7.4); still never `backdrop-blur` | `CLAUDE.md`, brief §5, §12 |
| Weights 400/500/600, "No 700" | 700 allowed for h1, h2, KPI values and button labels | brief §5 Typography |
| Visual direction: Linear, "trading desk" | Purity UI Dashboard look: light, soft, card-based | brief §4 |
| Principle 4 "no confetti" | One exception: the onboarding "project created" screen (owner request, 2026-11-30, already built) | brief §3 |
| Sidebar: 2px left accent border on active item | Active item is a white card with a teal icon tile (§8.1) | brief §6 |
| Buttons: `text-black` on accent, `font-medium` | §8.3 | brief §7 |

A new section "Light theme (owner decision, 2026-11-30)" in `docs/decisions.md` records the
whole change in a few lines and points here.

Unchanged: no `backdrop-blur`, no pills (`rounded-full` on buttons and badges), no emoji in UI
copy, no purple-pink gradients, icons ≤ 16px inside buttons, honesty conventions §7a, all of §10.

## 7. Tokens

`apps/web/src/styles/tokens.css` stays the only file with colour literals. Token **names stay
the same** so components keep working; only values change, plus three new tokens.

### 7.1 Colours

Start values. The two rules in §7.2 win over any value here: the builder may darken a value
until it passes, and must say which values changed.

```
/* Surfaces */
--bg-base:        #F8F9FA   page
--bg-surface:     #FFFFFF   cards, panels, inputs
--bg-elevated:    #EDF2F7   hover, selected row, skeleton blocks (visible on white)
--bg-overlay:     #FFFFFF   modals, popovers, toasts

/* Borders */
--border-subtle:  #EDF2F7   row dividers
--border-default: #E2E8F0   inputs, secondary controls
--border-strong:  #CBD5E0   hover border

/* Text */
--text-primary:   #2D3748
--text-secondary: #4A5568   (template #718096 is 4.0:1 — fails AA)
--text-tertiary:  #5A6B80   (template #A0AEC0 is 2.3:1 — fails AA)
--text-disabled:  #A0AEC0   disabled controls and the grey "not checked" dot only

/* Accent — teal */
--accent-primary:       #4FD1C5   fills: icon tiles, active states, progress bars, dots
--accent-primary-hover: #38B2AC
--accent-primary-muted: rgba(79,209,197,0.14)
--accent-text:          #285E61   NEW — teal for text, links, meaningful icons
--accent-strong:        #2C7A7B   NEW — primary button fill (white text 5.0:1)

/* Semantic — darker than the template so full-colour text passes */
--success: #276749
--warning: #9C4221
--danger:  #C53030
--info:    #2B6CB0

/* Verticals — never status, always with a text label */
--vertical-sports:      #22543D
--vertical-casino:      #6B46C1
--vertical-live-casino: #086F83
--vertical-poker:       #975A16
--vertical-bingo:       #97266D

--focus-outline: #319795        (3.5:1 on white, 3.1:1 on bg-elevated)
--on-accent:     #FFFFFF        icons on teal tiles, text on --accent-strong
--backdrop:      rgba(45,55,72,0.4)
```

These values were checked on 2026-11-30 against every rule in §7.2 (lowest: danger 4.55:1 on its
tint, tertiary 4.84:1 on bg-elevated, focus 3.1:1 on bg-elevated).

### 7.2 Contrast rules (tested)

1. Every **text** token (`text-primary`, `text-secondary`, `text-tertiary`, `accent-text`,
   each semantic and vertical colour) is at least **4.5:1** on `#FFFFFF`, on `--bg-base`, on
   `--bg-elevated` (hover and selected rows), and, for semantic and vertical colours, on its own
   12% badge tint.
2. `--focus-outline` is at least **3:1** on `#FFFFFF`, `--bg-base` and `--bg-elevated` (WCAG 1.4.11).

A unit test computes these ratios from `tokens.css` (WCAG relative-luminance formula) and fails
below the limit. `--accent-primary` is a fill colour and is not used for text; the colour-role
guard (`tests/guards/ui-colour-roles.ts`) gains `accent-text` and `accent-strong` and refuses
`text-accent`. Every current `text-accent` (16 uses: links, inline actions, the stepper's done
tick, small icons) becomes `text-accent-text`: on white, the light teal fails both 4.5:1 for
text and 3:1 for meaningful icons. Fills (`bg-accent`, `border-accent`) stay.

The white icon on a `#4FD1C5` tile is 1.9:1. It is decorative (`aria-hidden`, always next to a
text label), so 1.4.11 does not apply. Icons that carry meaning on their own do not use tiles.

### 7.3 Radii

```
--radius-sm:   8px    buttons, inputs, badges, small controls
--radius-icon: 12px   NEW — icon tiles
--radius-md:   15px   cards, panels, table cards
--radius-lg:   20px   modals
```

Status dots keep `rounded-[3px]`. `rounded-full` stays banned (no pills, no round avatars as
buttons).

### 7.4 Shadow

One token, `--shadow-card: 0 3.5px 5.5px rgba(0,0,0,0.04)`, exposed to Tailwind as
`shadow-card`. Used by cards and panels, the active sidebar item, icon tiles in the sidebar, and
popovers/modals. No other `shadow-*` utility, no `box-shadow` literal outside `tokens.css`.
Cards drop their visible border: `border-transparent` with `shadow-card`, or no border.

## 8. Components

### 8.1 Shell

- **Page:** `bg-canvas` (`--bg-base`), `color-scheme: light`.
- **Sidebar:** 260px wide, collapses to 80px, on `bg-canvas`, no right border. Each item is
  48px high, `radius-md`, 12px inner padding, label `text-sm` 600. Every item has a 30px icon
  tile (`radius-icon`): active item = white card with `shadow-card`, teal tile (`bg-accent`,
  white icon), label `text-primary`; inactive item = no card, white tile with `shadow-card` and
  teal icon, label `text-tertiary`, hover `bg-surface`. Settings still sits after a 1px rule.
- **Top bar:** 64px, `bg-canvas`, no bottom border. Project name left in 700 uppercase with wide
  tracking (wordmark). Search box right (260px, white, `radius-md`, border-default), then bell
  and avatar. The ⌘K shortcut stays.
- **Sub-header banner:** white card with `shadow-card`, semantic left border kept.

### 8.2 Cards, tables, KPIs

- **Card / panel:** `bg-surface`, `radius-md`, `shadow-card`, no visible border, padding 20.
- **Tables** sit in a card. Header row 12px uppercase `text-tertiary`, wide tracking, no
  background of its own (it is the card's white); rows divided by `border-subtle`; hover `bg-elevated`.
- **KPI tile (dashboard):** label `text-xs` 600 `text-tertiary`, value `text-lg` 700
  `text-primary`, and a 44px teal icon tile on the right with a 20px icon (sidebar tiles: 30px
  tile, 14px icon). The 16px limit is for icons inside buttons only. One Lucide icon per KPI: Your promos
  `Megaphone`, Tracked `Eye`, Your gaps `Target`, Flags `ShieldAlert`, Changes `Activity`. The
  honesty notes under values (not assessed, first scan, partial history) are unchanged.
- **Skeletons:** `bg-elevated` blocks on white cards, same shapes as today.

### 8.3 Buttons and inputs

- **Primary:** `bg-accent-strong`, white text, `radius-sm`, `text-xs` 700 uppercase, wide
  tracking, h-9 (md) / h-7 (sm) / h-6 (xs). Hover one step lighter.
- **Secondary (outline):** white, 1px `--accent-primary` border, `text-accent-text`, same type.
  Hover `bg-accent-muted`.
- **Ghost:** `text-secondary`, hover `bg-elevated`.
- **Destructive:** `text-danger`, `border-danger/40`, hover `bg-danger/10`.
- **Inputs:** white, `border-default`, `radius-sm`, h-9, focus = `border-accent` + the focus
  outline.
- Spinner still only inside a submitting button.

### 8.4 Badges, dots, modals, toasts

- Badges: `radius-sm`, semantic or vertical colour text on its 12% tint (passes §7.2).
- Status dots: as today, new colours.
- Modals: `bg-overlay`, `radius-lg`, `shadow-card`, backdrop `--backdrop`, **no blur**.
- Toasts: white, `shadow-card`, 4px semantic left border.

### 8.5 Typography

Inter stays. h1 20/28 700, h2 16/24 700, KPI value 18/24 700, buttons 12/16 700 uppercase,
body 14/20 400, labels 12–13 500–600. Mono unchanged.

### 8.6 Screens

All screens take the new tokens. Screens with their own colour work get checked one by one:
auth (sign-in, sign-up), onboarding wizard and stepper, create screen, dashboard, competitors,
compare (coverage dots and `gap` badges), compliance (hard/soft flags, not-assessed rows),
capture `/scan`, sources, extension page, primitives page.

## 9. Tests and guards that change

| File | Change |
|---|---|
| `apps/web/src/styles/tokens.unit.test.ts` | Expect the new §7 values (it mirrors brief §5) |
| new contrast test next to it | §7.2 rules |
| `tests/guards/ui-design-audit.unit.test.ts` | Allow `shadow-card` only; allow radii up to 20px via the four tokens and `rounded-[12px]`/`rounded-icon`; `font-bold` allowed; `rounded-full`, `backdrop-blur`, other shadows, colour literals still flagged |
| `tests/guards/ui-colour-roles.ts` | Add `accent-text`, `accent-strong`; refuse `text-accent` |
| `apps/web/src/styles/focus.unit.test.ts` | New focus colour, 3:1 check |
| `e2e/s10a-design-system.spec.ts` and screen specs | Re-run; fix only what the new look breaks, never the honesty assertions |

Acceptance: `pnpm verify:s10a`, `pnpm verify:s10b`, `pnpm verify:s10d` pass, plus unit and
lint. Screenshots of every screen in §8.6 are shown to the owner before the work is called done.

## 9a. What exists today (checked 2026-11-30)

- **Screens built:** sign-in, sign-up, onboarding (5 steps + create screen), dashboard,
  competitors, compare, compliance, scan, scan/sources, extension, primitives. Generate and
  Settings are sidebar links to pages that are not built (S10c); the landing page is S10e. Only
  built screens are in scope; S10c and S10e build theirs in the new look.
- **Shell elements:** sidebar collapse (56px today), bell with unread dot, avatar initials with a
  log-out menu, and the ⌘K search box all exist. Nothing new is added; only their look changes
  (collapse width becomes 80px). The avatar keeps its square-ish `radius-sm` box, never
  `rounded-full`.
- **Tests that read colours or classes:** none pin a colour. `e2e/s10a-design-system.spec.ts`
  checks the `soon` opacity (0.4), which stays. There are no screenshot baselines.

## 10. Left to the builder

- The final values go into both `tokens.css` and the brief §5 table (the token test mirrors the
  brief), and the builder lists which start values it changed.
- How the sidebar collapse looks at 80px (tiles only, labels hidden).
- Hover and pressed shades of each control, within the tokens.

## 11. Order of work

1. Tokens, contrast test, guards and brief/`CLAUDE.md`/decisions text (one change, so the rules
   and the code never disagree).
2. Shell: sidebar, top bar, banner.
3. Primitives: button, input, badge, card, table, dialog, toast, skeleton, KPI tile.
4. Screen pass (§8.6) with screenshots.
5. Verify commands.

# BetPromoAI — Design Brief

> **v2.0**, 25 August 2026 — matches the locked V1 specification.
> **Scope:** the whole of V1. All 19 screens in §8.
> **Read alongside:** `01-v1-specification.html` (screen behaviour), `02-promotion-taxonomy.html`
> (data shapes), `03-compliance-rules.html` (flag content).
>
> **Using this with an AI agent:** provide this file plus the V1 Specification. Ask for one
> screen at a time, naming its stage number. Iterate. The agent should ask before guessing.

---

## 1. Product essence

**MVP (owner decision, 2026-11-27): casino and live casino operators only.** Sports betting,
poker and bingo show as disabled product choices with a `soon` badge (§7a). See
`docs/decisions.md`, "MVP product scope".

Competitor intelligence for sportsbook and casino operators. Operators add up to three
competitor promotion pages; the system reads and parses them into structured promotions,
compares them, checks the operator's own promotions (never a competitor's) for compliance
against the operator's licence jurisdictions, and generates counter-promotions. A professional work tool used daily by marketing and product teams. Not a
consumer product, not a dashboard-for-fun, not a marketing site. **Bloomberg terminal crossed
with Linear** — dense, fast, serious, respected.

## 2. Target users

**Primary — Marketing Lead.** Head of Promotions / Acquisition Lead / PM. Desktop-bound, large
monitor, ten-plus tabs. Lives in Linear, Notion, Mixpanel. Finds generic SaaS UIs patronising.
Wants to feel in control, informed, a step ahead. Hates tools that feel like toys.

**Secondary — Compliance Officer.** Reads flags carefully, skims everything else. Needs the
rule, the citation and the fix — not a chat window.

**Third — the operator with no site yet.** Building their lineup is why they came. Same
screens with empty states; their value is concentrated in generation.

## 3. Design principles

1. **Information over decoration.** No hero images, mascots, decorative gradients, or empty
   space for aesthetic reasons.
2. **Speed feels like power.** Fast transitions, instant feedback, shortcuts on hover,
   command palette everywhere.
3. **Dense but readable.** Linear, not landing page. Density without clutter comes from
   hierarchy and restraint.
4. **Professional, not playful.** No emoji in UI copy, no "✨ Welcome!", no confetti — one
   exception: the onboarding "project created" screen (owner request, 2026-11-30).
5. **Honest about what it knows.** See §7a. Outranks aesthetics: the interface must never let
   absence read as reassurance.

## 4. Visual direction

**Inspiration:** the Purity UI Dashboard look (owner decision, 2026-11-30): light grey page,
white cards with a soft shadow, large radii, teal accent, teal icon tiles. Only its visual
language is used — no code, images or brand.

**Should feel like** a calm, clear operations dashboard: light, card-based, dense but readable.

**Must not feel like** Bootstrap-era SaaS · web3 trading apps · consumer betting apps (green
felt, chips, glossy buttons) · typical AI products (purple-pink gradients, sparkles, chat
bubbles front and centre) · landing pages.

---

## 5. Design tokens

Light theme is the only theme (owner decision, 2026-11-30; it replaced the dark theme, see
`docs/superpowers/specs/2026-11-30-light-theme-design.md`).

```
/* Surfaces */
--bg-base:        #F8F9FA   page
--bg-surface:     #FFFFFF   cards, panels, inputs
--bg-elevated:    #EDF2F7   hover, selected row, skeleton blocks
--bg-overlay:     #FFFFFF   modals, popovers, toasts

/* Borders */
--border-subtle:  #EDF2F7   row dividers
--border-default: #E2E8F0   inputs, secondary controls
--border-strong:  #CBD5E0   hover border

/* Text */
--text-primary:   #2D3748
--text-secondary: #4A5568
--text-tertiary:  #5A6B80
--text-disabled:  #A0AEC0   disabled controls and the grey "not checked" dot only

/* Accent — teal. The light teal is a fill; teal text uses --accent-text */
--accent-primary:       #4FD1C5
--accent-primary-hover: #38B2AC
--accent-primary-muted: rgba(79,209,197,0.14)
--accent-text:          #285E61
--accent-strong:        #2C7A7B   primary button fill under white text

/* Semantic */
--success: #276749
--warning: #9C4221    /* soft compliance flags, stale sites */
--danger:  #C53030    /* hard compliance flags, failed reads */
--info:    #2B6CB0

--focus-outline: #319795
--on-accent:     #FFFFFF
--backdrop:      rgba(45,55,72,0.4)
```

Every text colour reaches 4.5:1 on the page, a card and the hover surface, and a semantic or
vertical colour also on its own 12% badge tint (`apps/web/src/styles/contrast.unit.test.ts`).

### Vertical colours

Colour-coded consistently everywhere — badges, comparison tables, compliance flags, generated
promotions:

```
sports        #22543D   green
casino        #6B46C1   violet
live_casino   #086F83   cyan
poker         #975A16   amber
bingo         #97266D   rose
cross/multi   neutral — --bg-elevated + subtle border
```

**Never use vertical colours for status.** Status uses semantic colours only. A violet badge
always means casino, never "warning".

### Typography

```
UI:   Inter (Inter Variable via next/font)
Mono: JetBrains Mono / Geist Mono / ui-monospace — data, IDs, URLs, rule references

display-lg  32/40   page titles (rare)
display     24/32   KPI values
h1          20/28   screen titles
h2          16/24   section heads, card titles
h3          14/20   sub-sections
body        14/20   default and table cells
small       13/18   labels, metadata
xs          12/16   timestamps, captions, badges
mono-data   13/18   numeric values, IDs, rule references
```

Weights: 700 h1, h2, KPI values and button labels (buttons uppercase, wide tracking); 600 other
headings and emphasised values, 500 labels and nav, 400 body. No italics outside rare quotes.
Slight negative tracking on larger sizes.

### Spacing & radii

```
Scale: 4, 8, 12, 16, 20, 24, 32, 48, 64
Section gap 24 · card padding 16–20 · table row 40 (compact) / 44 (default)
Sidebar 260 · top bar 64

--radius-sm:   8px    buttons, inputs, badges, small controls
--radius-icon: 12px   icon tiles
--radius-md:   15px   cards, panels
--radius-lg:   20px   modals
```

Nothing above 20px; no pills (`rounded-full`).

### Elevation

One soft shadow, `--shadow-card: 0 3.5px 5.5px rgba(0,0,0,0.04)` (`shadow-card`), under cards,
panels, the active sidebar item, sidebar icon tiles, popovers and modals. Cards have no visible
border. `bg-elevated` for hover and selection. No other shadow. **Never `backdrop-blur`.**

---

## 6. Layout

```
┌──────────────────────────────────────────────────────────────┐
│ Top bar (48)  [project]   [⌘K search]   [alerts] [avatar]     │
├──────────┬───────────────────────────────────────────────────┤
│ Sidebar  │  Main content (max-width 1440, fluid)             │
│ (240)    │                                                   │
│ • Dashboard · Competitors · Compare · Compliance · Generate  │
│ • ──────                                                     │
│ • Settings                                                   │
└──────────┴───────────────────────────────────────────────────┘
```

Sidebar 260px on the page colour, collapses to 80px. Each item 48px with a 30px icon tile
(`radius-icon`). Active item: a white card with `shadow-card`, teal tile with a white icon,
primary label. Inactive: white tile with `shadow-card` and a teal icon, tertiary label. Sections
divided by 1px rules, not headings.

Top bar (64px, page colour, no border): project name left in 700 uppercase (clickable), then on
the right the ⌘K search box (~260px, white), bell with unread count as an accent dot (not a red
badge), avatar.

**Sub-header banner slot.** Directly beneath the top bar, above page content. Persistent,
dismissible per session, returns until resolved. Used for the product-mix re-scan warning
(stage 02). Semantic left border, one line of text, one inline action, close control.

Content: page header block (h1 20px, optional 13px tertiary description, actions right) ·
section h2 16px/700 · card `bg-surface` + `shadow-card` + `radius-md` + padding 20, no visible
border · table full-width in card, horizontal row dividers only.

---

## 7. Components

Base: **shadcn/ui** + Tailwind. Customise tokens rather than rebuilding.

**Buttons.** Labels `text-xs` 700 uppercase, wide tracking, `radius-sm`. Primary
`bg-accent-strong` + white text. Secondary white + 1px teal border + `text-accent-text`, hover
`bg-accent-muted`. Ghost no border/bg. Destructive `border-danger/40` + `text-danger` +
transparent bg, hover `bg-danger/10`. Sizes h-9 / h-7 / h-6. Icons Lucide 14px (12px in small). No large buttons except onboarding CTAs. No pills.

**Inputs.** `h-9` · `bg-surface` · `border-default` · `radius-sm` · `text-sm` · `px-2.5`.
Focus = border colour change, no glow, no ring. Labels above, 12px secondary medium, `mb-1.5`.
Helper below, 12px tertiary. Error: `border-danger/60`, helper in danger.

**Tables.** Header on the card's white, 40px, 12px uppercase tertiary with wide tracking. Rows 44px,
subtle dividers, hover `bg-elevated`. Selected: `bg-elevated` + 2px left accent. Sort chevrons
on hover. Empty state: centred message, tertiary, one action, no illustration.

**Badges.** `radius-sm` (not pill) · `px-1.5 py-0.5` · `text-xs` · `font-medium`. Variants:
neutral, accent, semantic at 12% bg with full-colour text, and **vertical** per §5.

**Status dots.** 6px circle, semantic colour. Never a badge where a dot suffices.

**Modals.** Max width 480 (actions) / 640 (content). `bg-overlay` + `shadow-card` +
`radius-lg`. Backdrop `--backdrop`, **no blur**. Close top-right.

**Toasts.** Top-right stack, `bg-overlay` + `shadow-card` + 4px semantic left border. 13px, auto-dismiss 4s,
actionable ones persist.

**Skeletons.** Always. `bg-elevated` pulsing blocks matching final content shape. **Never a
spinner on page load.** Spinner only inside a submitting button.

---

## 7a. Honesty conventions — MANDATORY

From locked decisions. These outrank visual preference.

**Em-dash rule (37).** Anywhere a value depends on history and no history exists, render `—`
in `--text-tertiary` (readable on white; light theme, 2026-11-30) with a 9–10px tertiary caption explaining why ("first scan"). **Never a
zero.** Zero claims nothing changed; a dash says there is nothing to compare. Applies to
change counts, every delta, and the activity feed.

**Not assessed ≠ passed (30).** An unchecked compliance area — uncovered jurisdiction, rule
not observable from a public page — renders as a neutral row with a grey dot and explicit
wording. Never a green tick. Never omitted. A clean screen means "we found no breaches";
without this it also silently means "we didn't look".

**Absent ≠ not offered (19).** A competitor with no presence in the operator's vertical shows
a small tertiary label ("no casino"), never an empty circle. An empty circle means "they
don't offer this", which would be false.

**Provisional results are labelled (40).** An ambiguous match defaults to "same, changed", is
marked provisional, and carries confirm/reject inline on the change item — not a separate
queue. Shown immediately; never waits for an answer.

**Destructive actions state what is destroyed (25).** Removing a competitor opens a dialogue
naming specific counts — promotions tracked, changes recorded, history start date — and that
it cannot be undone. Not a generic "are you sure?". Destructive styling on confirm, never the
default focus.

**Unavailable features are visible, not hidden (33).** Disabled export options render at 40%
opacity with a `soon` badge, in position. Direction without a date.

**Show the work, in plain language (13).** The capture chain-of-thought lists every real
operation: done (accent tick), in progress (warning dot), waiting (grey ring), and **skipped
with a reason** ("skipped Poker — you don't run it"). Human language — "opened the Casino tab"
— never a CSS selector. Skipped steps shown, not hidden; silently doing less looks broken.

---

## 8. Screens — all of V1

Desktop only, min-width 1280. Below that: "BetPromoAI is built for desktop. Open on a larger
screen to continue." No half-responsive screens. Stage numbers refer to the V1 Specification.

| # | Screen | Stage | Notes |
|---|---|---|---|
| 1 | Landing page | 00 | **The only screen with marketing aesthetics.** Must name sportsbook *and* casino. MVP (2026-11-27): names casino and live casino; no sportsbook claim. |
| 2 | Sign up / Log in | 01 | Email, password, confirm. No SSO, no social buttons, no "or continue with". |
| 3 | Onboarding 1 — Operator profile | 02 | Company, region, licences (multi), product type (multi-checkbox). Live active-type count. |
| 4 | Onboarding 2 — Your setup | 03 | Website yes/no branch, optional promo URL, document upload. |
| 5 | Onboarding 3 — Competitors | 04 | Up to 3, live domain chips, "ready to scan", counter. |
| 6 | Onboarding 4 — Extension | 05 | Download, 4-step guide, **live connection detection**, "I'll do this later". |
| 7 | Onboarding 5 — Review | 06 | Full editable summary, "Create project and start generating", 3-day draft note. |
| 8 | Capture / chain of thought | 07 | Operation log, skipped-with-reason, stop control, backgroundable. |
| 9 | Extension-required block | 07 | Which competitor, why, inline download, auto-resume on install. |
| 10 | Parsing progress | 08 | Per-source rows, vertical count pills, skeletons. |
| 11 | Dashboard | 09 | KPI strip (em-dash rule), verticals column, 3-row table, alerts panel. |
| 12 | Competitor detail | 10 | Promotion table, vertical-coloured badges, row expands to source wording. |
| 13 | Comparison & gaps | 11 | Coverage matrix per vertical, "no casino" cells, gap summary. |
| 14 | Compliance review | 12 | Flag cards with rule id + citation link, severity, **not-assessed rows**. The operator's own and generated promotions only; competitor promotions never show flags. |
| 15 | Generate promotions | 13 | One button, settings row, result table. |
| 16 | Single promotion + chat | 13 | Two-column: structured promotion + live compliance left, scoped chat right. |
| 17 | Export dialog | 14 | Copy, Download live; Jira, Webhook disabled with `soon`. |
| 18 | Settings | — | Product mix (triggers banner), competitors (triggers delete dialogue), own compliance rules. |
| 19 | Alert email | 16 | Not an app screen. Change list with type pills, suggested response block. |

**Required states for every screen:** default, loading (skeletons), empty, and — where
applicable — **first run with no history** (§7a).

**Copy tone samples** (verbatim or close):

- 1: "Set up your workspace" · "A few details help us tailor compliance checks and promotion
  suggestions to your market."
- 2: "Tell us about your site" · "All optional. If you're still planning your site, skip
  straight through."
- 3: "Add competitors to monitor" · "Paste promotion page URLs. Up to three."
- 4: "Install the browser extension" · "Some competitor sites block automated readers. The
  extension reads them in your own browser, so they work like any other site."
- 5: "Review your setup" · "Check everything before we create your project."

**Never write onboarding copy that promises behaviour V1 doesn't have.** The previous version
of this brief promised "monitoring daily" and "your first report within an hour" — both untrue
at the time. Check every promise against the V1 Specification.

---

## 9. Interactions & motion

150ms ease-out hover, 200ms drawers and modals. No bounce, no spring. Every interactive
element has a hover state — ~4% lightness shift or a border step. Focus is visible but not
ringed: border colour change plus a 1px offset outline in solid teal (token `--focus-outline`),
which keeps at least 3:1 contrast against every surface (WCAG 1.4.11). Never remove the outline
(`outline-none`) without this replacement. Skeletons over spinners. Empty states are copy plus
one action, no illustration, no icon over 20px. ⌘K (Ctrl K off macOS) opens the command palette,
Esc closes any overlay, tab order is logical.

> Changed 15 November 2026 by the owner: the outline was `accent/40`, about 2.5:1 against
> `--bg-base` — below the WCAG 3:1 minimum for a focus indicator.

## 10. Accessibility

All body text passes WCAG AA. Never `outline: none` without a replacement. Real headings,
buttons, labels. **Vertical colours must never be the only carrier of meaning** — always pair
with a text label; the six-colour palette is not colourblind-safe alone.

## 11. Output format when generating designs

1. A **single React component** — TypeScript + Tailwind + shadcn/ui
2. All states inline via a `state` prop: `"loading" | "empty" | "first-run" | "default"`
3. Placeholder data in `const mockData` at the top, realistic to the domain — real domains
   (`bet365.com`, `leovegas.com`, `casumo.com`), real licences (UKGC, MGA), real promotion
   types from the taxonomy, real rule ids from the compliance ruleset
4. No dependencies beyond `lucide-react`, shadcn/ui primitives and React
5. Comments marking any intentional deviation from this brief, with justification

For a wireframe instead: a single inline SVG with labelled regions and realistic copy.

---

## 12. Explicit don'ts

❌ Purple-to-pink gradients · glassmorphism / backdrop-blur · radii above 20px · cartoon illustrations, mascots, 3D icons · emoji in UI copy · marketing hero sections
inside the app · a dark mode · any shadow but `shadow-card` · light-grey text below WCAG AA ·
pill-shaped buttons · centred
narrow-column layouts outside onboarding · "Get started in minutes ✨" copy · testimonials or
feature grids inside the app · animated gradients or backgrounds · icons over 16px inside
buttons · the word "magic" · casino clichés (green felt, chips, dice, cards, roulette)

❌ **A zero where an em-dash belongs** (§7a)
❌ **A green tick for something that was not checked** (§7a)
❌ **A spinner hiding work the chain-of-thought should show** (§7a)

---

## 13. Previously open questions — answered

| Question | Answer |
|---|---|
| Compliance flag severity tiers? | **Yes — `soft` and `hard`.** Soft warrants review; hard should not launch as-is. |
| Workspace model? | **One project per operator account in V1.** No workspace switcher to design. |
| Notification channels from the bell? | **In-app and email.** Jira and webhook visible but disabled. |
| Logo / wordmark? | None exists. Default: wordmark in Inter 600, tracking-tight, no symbol. |

---

*Version 2.0, 25 August 2026. Update this file — do not create v3 files.*

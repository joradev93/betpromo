/**
 * Landing page copy (S10e draft). Every claim maps to a shipped phase; the "coming soon" items do
 * not and say so. MVP scope (owner decision, 2026-11-27): casino and live casino only, so the page
 * never says "sportsbook".
 *
 * The sample promotions are real parsed output from the fixture corpus, shown without the
 * operator's name (owner request, 2026-12-07: "Competitor A", "Competitor B"):
 * - Competitor A: fixtures/olybet.eu-2026-11-27-8 ("Live Casino Cashback") and
 *   fixtures/olybet.eu-2026-11-27-2 (the casino welcome offer)
 * - Competitor B: fixtures/1win.io-2026-11-27-2 ("Welcome Bonus up to 600% and 500 FS")
 * Values are copied from expected.json and the quote from its raw_text. Nothing is inferred.
 *
 * The screenshots in apps/web/public/landing/ are made by scripts/landing-screenshots.ts from
 * e2e test data, with every competitor name replaced.
 */

export const HERO = {
  title: 'Know what your competitors are offering. Today, not last month.',
  lead: 'Promotion intelligence for casino and live casino operators. Add up to three competitor promotion pages. BetPromoAI reads every offer, shows where they beat you, and drafts your answer.',
  startFree: 'Start free',
  logIn: 'Log in',
} as const;

/** One real parsed promotion: the source sentence, then the fields read from it. */
export const SAMPLE = {
  caption: 'Real output, read from a competitor page',
  competitor: 'Competitor A',
  name: 'Live Casino Cashback',
  quote:
    'Get more out of your live casino this week with 10% cashback on eligible Live Casino games. Opt in, play from Tuesday to Thursday, and earn cashback on your net losses — up to €100 every week.',
  fields: [
    { label: 'Bonus type', value: 'cashback' },
    { label: 'Cashback', value: '10%' },
    { label: 'Maximum', value: '€100 per week' },
    { label: 'Paid on', value: 'net losses' },
    { label: 'Days', value: 'Tuesday to Thursday' },
  ],
  notStated: { label: 'Wagering on cashback', value: 'not stated on the page' },
} as const;

export const STEPS = {
  title: 'How it works',
  items: [
    {
      title: 'Add your competitors',
      body: 'Paste up to three promotion pages. Add your own page or a document with your current offers.',
    },
    {
      title: 'Every offer is read',
      body: 'Each promotion is split into its parts: what the player does, what they get, and the terms. You watch every step while it runs.',
    },
    {
      title: 'Compare and answer',
      body: 'See where competitors offer something you do not. Draft a counter-offer and see what it costs before you launch it.',
    },
  ],
} as const;

export const GAP = {
  title: 'See the gap, line by line',
  lead: 'Offers are compared by how they work, not by what they are called. A cashback named "Weekly Boost" still lines up with every other cashback.',
  columns: {
    line: 'Offer',
    competitors: ['Competitor A', 'Competitor B'],
    you: 'Your offers (example)',
  },
  rows: [
    {
      line: 'Live casino cashback',
      competitors: ['10% up to €100 a week', 'not offered'],
      you: 'not offered',
      status: 'gap',
    },
    {
      line: 'Casino welcome bonus',
      competitors: ['100% up to €200, 35x wagering', 'up to 600% and 500 free spins'],
      you: '100% up to €300, 30x wagering',
      status: 'matched',
    },
  ],
  shot: {
    src: '/landing/compare.png',
    alt: 'The comparison screen: every kind of casino promotion as a line, with you and each competitor side by side, and the gaps marked',
  },
} as const;

export const CALCULATOR = {
  title: 'Know what an offer costs before you launch it',
  lead: 'The calculator prices every promotion on a line under the same assumptions: yours, your draft and each competitor’s.',
  points: [
    'Value per player, cost per level, per week and in total, from the terms each page states.',
    'Set your own RTP, average deposit and number of players.',
    'Try new values on your draft, then apply them in one click.',
    'Export the table as CSV for your finance team.',
    'A term the page does not state is shown as missing. It is never filled with a typical value.',
  ],
  shot: {
    src: '/landing/calculator.png',
    alt: 'The calculator: your draft tournament and two competitor tournaments priced level by level',
  },
} as const;

export const CHAT = {
  title: 'Ask about any offer, change it in plain words',
  lead: 'Every comparison line has its own assistant. It knows your promotions and every competitor promotion on that line.',
  points: [
    'Ask which competitor is more generous, or why a value is in your draft.',
    'Request a change, such as "make wagering 30x". The draft is updated at once.',
    'Answers use the data on the line: your promotions and each competitor’s.',
  ],
  shot: {
    src: '/landing/chat.png',
    alt: 'A comparison line with its assistant: the request "make wagering 30x" and the reply that confirms the change',
  },
} as const;

export const ANSWER = {
  title: 'Close the gap',
  items: [
    {
      title: 'Drafted counter-offers',
      body: 'One click drafts promotions that close your gaps, inside the limits you set.',
    },
    {
      title: 'Copy or download',
      body: 'Take the finished promotion to your team as text or a file.',
    },
  ],
} as const;

export const HONESTY = {
  title: 'We never guess',
  items: [
    'If the page does not say it, we leave it empty. We never fill a gap with a typical value.',
    'Every value links back to the sentence it came from.',
    'A check that did not run is shown as not run. It is never shown as passed.',
  ],
} as const;

export const SOON = {
  title: 'Coming next',
  items: [
    {
      title: 'Overnight monitoring',
      body: 'Competitor pages checked every night. An email in the morning when an offer changes, with a drafted response.',
    },
    {
      title: 'Compliance check',
      body: 'Your own and drafted promotions checked against UKGC and MGA rules. Every flag cites the rule it comes from.',
    },
  ],
} as const;

export const CLOSING = {
  title: 'See your competitors’ casino offers in one place',
  body: 'Casino and live casino. Desktop.',
} as const;

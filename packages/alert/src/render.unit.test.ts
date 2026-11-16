import { ROW_NAMES } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import type { ChangeEntry, ChangeSet } from './changes.ts';
import { recommendationsFor } from './recommendations.ts';
import { composeAlert } from './index.ts';
import { renderAlert } from './render.ts';
import { defined, itemPage, lastScan, listPage, makePromotion } from './test-support.ts';
import { loadPalette, withAlpha } from './tokens.ts';

const palette = loadPalette();
const at = (out: string, text: string) => out.indexOf(text);
const casinoDeposit = { vertical: 'casino', row: 'deposit_offer' } as const;

const entry = (over: Partial<ChangeEntry> = {}): ChangeEntry => ({
  promotion_id: 'p-0001',
  name: 'Welcome Pack',
  status: 'changed',
  pills: [casinoDeposit],
  list_only: false,
  provisional: false,
  currency: 'AMD',
  currency_before: 'AMD',
  parts: 1,
  lines: [
    {
      kind: 'field',
      field: 'wagering_requirement',
      component: { ...casinoDeposit, index: 0 },
      from: 35,
      to: 25,
    },
  ],
  ...over,
});
const setOf = (entries: ChangeEntry[], over: Partial<ChangeSet> = {}): ChangeSet => ({
  competitor: 'vbet.am',
  scanned_at: '2026-11-16T02:00:00.000Z',
  complete: true,
  entries,
  ...over,
});
const html = (set: ChangeSet, appUrl?: string) =>
  renderAlert(
    set,
    recommendationsFor(set),
    appUrl === undefined ? { palette } : { palette, appUrl },
  ).html;

describe('renderAlert: the email of spec stage 16', () => {
  it('has the subject, the date and the change', () => {
    const out = renderAlert(setOf([entry()]), recommendationsFor(setOf([entry()])), { palette });
    expect(out.subject).toBe('Competitor update detected — vbet.am');
    expect(out.html).toContain('<title>Competitor update detected — vbet.am</title>');
    expect(out.html).toContain('16 Nov 2026, 02:00 UTC');
    expect(out.html).toContain('Changed');
    expect(out.html).toContain('Wagering requirement');
    expect(out.html).toContain('35x');
    expect(out.html).toContain('25x');
  });

  it('lists sections new, changed, expired and omits an empty one', () => {
    const out = html(
      setOf([
        entry({ status: 'new', promotion_id: 'p-1', name: 'Alpha', lines: [] }),
        entry({ status: 'expired', promotion_id: 'p-2', name: 'Omega', lines: [] }),
      ]),
    );
    expect(out.indexOf('>New<')).toBeGreaterThan(-1);
    expect(out.indexOf('>Expired<')).toBeGreaterThan(out.indexOf('>New<'));
    expect(out).not.toContain('>Changed<');
  });
});

describe('renderAlert: determinism (phase S05)', () => {
  it('renders the same change set to the same bytes', () => {
    const set = setOf([entry()]);
    expect(html(set)).toBe(html(set));
  });

  it('does not depend on the key order of the change set', () => {
    const a = entry();
    const reordered = Object.fromEntries(Object.entries(a).reverse()) as unknown as ChangeEntry;
    expect(html(setOf([reordered]))).toBe(html(setOf([a])));
  });
});

describe('renderAlert: colours come from the design tokens (phase S05, D5)', () => {
  const allowed = new Set<string>(Object.values(palette));
  for (const value of Object.values(palette)) {
    if (/^#[0-9a-f]{6}$/i.test(value)) allowed.add(withAlpha(value, 0.12));
  }

  it('every colour in the email is a token or a token at 12%', () => {
    const out = html(
      setOf(
        [
          entry({ provisional: true }),
          entry({
            status: 'new',
            promotion_id: 'p-2',
            pills: [{ vertical: 'multi', row: 'cashback' }],
            lines: [],
          }),
        ],
        { complete: false },
      ),
    );
    const colours = out.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g) ?? [];
    expect(colours.length).toBeGreaterThan(0);
    for (const c of colours) expect(allowed).toContain(c);
  });

  it('a casino pill is painted with --vertical-casino and labelled', () => {
    const out = html(setOf([entry()]));
    const casino = defined(palette['vertical-casino']);
    expect(out).toContain(`color:${casino}`);
    expect(out).toContain(`background-color:${withAlpha(casino, 0.12)}`);
    expect(out).toContain(`Casino · ${ROW_NAMES.deposit_offer}`);
  });

  it('a multi-product pill is neutral and still labelled', () => {
    const out = html(
      setOf([entry({ pills: [{ vertical: 'multi', row: 'cashback' }], lines: [], status: 'new' })]),
    );
    expect(out).toContain(`Multi-product · ${ROW_NAMES.cashback}`);
    expect(out).toContain(`background-color:${defined(palette['bg-elevated'])}`);
  });
});

describe('renderAlert: honesty (design brief §7a)', () => {
  it('a side not stated before is an em-dash with its caption, never a zero (D8)', () => {
    const out = html(
      setOf([entry({ lines: [{ kind: 'field', field: 'ends_on', to: '2026-12-31' }] })]),
    );
    expect(out).toContain('—');
    expect(out).toContain('not stated before');
    expect(out).toContain('31 Dec 2026');
    expect(out).not.toMatch(/>0</);
  });

  it('the em-dash caption is 10px, as the design brief §7a says (review M6)', () => {
    const out = html(
      setOf([entry({ lines: [{ kind: 'field', field: 'ends_on', to: '2026-12-31' }] })]),
    );
    expect(out).toMatch(/font-size:10px[^>]*>\(not stated before\)/);
  });

  it('an incomplete scan says removals were not checked (D9)', () => {
    expect(html(setOf([entry()], { complete: false }))).toContain(
      'Scan incomplete — removals not checked.',
    );
    expect(html(setOf([entry()]))).not.toContain('Scan incomplete');
  });

  it('a provisional match is labelled with confirm and reject links (D7)', () => {
    const out = html(
      setOf([entry({ provisional: true, promotion_id: 'p 1' })]),
      'https://app.test/',
    );
    expect(out).toContain('Provisional match');
    expect(out).toContain('href="https://app.test/promotions/p%201?match=confirm"');
    expect(out).toContain('href="https://app.test/promotions/p%201?match=reject"');
  });

  it('a provisional match names the promotion it was matched to', () => {
    const out = html(setOf([entry({ provisional: true, matched_to: 'Friday <Boost>' })]));
    expect(out).toContain('Matched to: Friday &lt;Boost&gt;');
  });

  it('the links default to the local app', () => {
    expect(html(setOf([entry({ provisional: true })]))).toContain(
      'href="http://localhost:3000/promotions/p-0001?match=confirm"',
    );
  });

  it('a promotion seen only on a list says so and has no pill (Review Focus 3)', () => {
    const listed: Record<string, unknown> = {
      ...entry({ status: 'new', pills: [], list_only: true, lines: [] }),
    };
    delete listed['currency'];
    const out = html(setOf([listed as unknown as ChangeEntry]));
    expect(out).toContain('Seen on the list page only — details not read yet.');
    expect(out).not.toContain('data-pill');
  });

  it('every recommendation says it was not checked for compliance (D3)', () => {
    const out = html(setOf([entry()]));
    expect(out).toContain('Recommendation:');
    expect(out).toContain('Not checked for compliance.');
    expect(out).not.toContain('Suggested response');
    expect(out).not.toMatch(/>Draft</);
  });

  it('puts each recommendation right under its change, once (owner, 2026-11-16)', () => {
    const out = html(
      setOf([
        entry({
          lines: [
            { kind: 'field', field: 'wagering_requirement', from: 3, to: 5 },
            { kind: 'field', field: 'max_bonus', from: 50000, to: 100000 },
          ],
        }),
      ]),
    );
    const at = (text: string) => out.indexOf(text);
    expect(at('Wagering requirement')).toBeLessThan(at('Theirs is now 5x.'));
    expect(at('Theirs is now 5x.')).toBeLessThan(at('Maximum bonus'));
    expect(at('Maximum bonus')).toBeLessThan(at('Theirs is now 100,000 AMD.'));
    expect(out.split('Theirs is now 5x.')).toHaveLength(2);
  });

  it('a new promotion has its recommendation under its name', () => {
    const out = html(setOf([entry({ status: 'new', lines: [] })]));
    expect(at(out, 'Welcome Pack')).toBeLessThan(at(out, 'Recommendation:'));
  });
});

describe('renderAlert: final review fixes', () => {
  it('a provisional entry with no lines still shows the question (C1)', () => {
    const out = html(setOf([entry({ provisional: true, matched_to: 'Old Name', lines: [] })]));
    expect(out).toContain('Provisional match');
    expect(out).toContain('Matched to: Old Name');
  });

  it('a first read says so and shows its parts (I2)', () => {
    const out = html(setOf([entry({ first_read: true, lines: [] })]));
    expect(out).toContain(
      'Its own page was read for the first time — these are its terms as now stated.',
    );
    expect(out).toContain(`Casino · ${ROW_NAMES.deposit_offer}`);
  });

  it('each side of a money value has its own currency (I4)', () => {
    const { currency_before: _drop, ...rest } = entry({
      lines: [{ kind: 'field', field: 'max_bonus', from: 50000, to: 100000 }],
    });
    void _drop;
    const out = html(setOf([rest]));
    expect(out).toContain('50,000</span>');
    expect(out).toContain('100,000 AMD');
    expect(out).not.toContain('50,000 AMD');
  });

  it('names the part when two parts share a row (I3)', () => {
    const out = html(
      setOf([
        entry({
          parts: 3,
          pills: [{ vertical: 'sports', row: 'paid_as_winner_on_event' }],
          lines: [
            {
              kind: 'field',
              field: 'sport',
              component: { vertical: 'sports', row: 'paid_as_winner_on_event', index: 1 },
              from: 'Basket',
              to: 'Basketball',
            },
            {
              kind: 'component_removed',
              component: { vertical: 'sports', row: 'paid_as_winner_on_event', index: 2 },
            },
          ],
        }),
      ]),
    );
    expect(out).toContain('part 2');
    expect(out).toContain('Removed one part: ');
    expect(out).toContain('was part 3');
  });
});

describe('renderAlert: key terms on a new promotion (owner, 2026-11-16)', () => {
  it('writes the terms after the name, each with its own kind and currency', () => {
    const out = html(
      setOf([
        entry({
          status: 'new',
          lines: [],
          terms: [
            { field: 'max_bonus', value: 50000 },
            { field: 'min_odds', value: 1.5 },
          ],
        }),
      ]),
    );
    expect(out).toContain('maximum bonus 50,000 AMD, minimum odds 1.50');
  });

  it('escapes a free-text term', () => {
    const out = html(
      setOf([
        entry({ status: 'new', lines: [], terms: [{ field: 'sport', value: '<i>Foot</i>' }] }),
      ]),
    );
    expect(out).toContain('sport &lt;i&gt;Foot&lt;/i&gt;');
  });
});

describe('renderAlert: competitor text is data (Review Focus 1, 2)', () => {
  it('escapes markup in competitor text', () => {
    const out = html(setOf([entry({ name: `<b>A & "B"</b>` })]));
    expect(out).toContain('&lt;b&gt;A &amp; &quot;B&quot;&lt;/b&gt;');
    expect(out).not.toContain('<b>A');
  });

  it('escapes competitor text in every place it appears (review M7)', () => {
    const out = html(
      setOf([
        entry({
          provisional: true,
          matched_to: 'Old <script>',
          lines: [
            {
              kind: 'field',
              field: 'levels',
              from: [{ condition: '<b>Gold</b>', cashback_percent: 5 }],
              to: [{ condition: 'A & "B"', cashback_percent: 6 }],
            },
            { kind: 'field', field: 'sport', from: "<i>it's</i>", to: 'Foot' },
          ],
        }),
        entry({
          promotion_id: 'p-2',
          status: 'new',
          lines: [],
          terms: [{ field: 'sport', value: '<u>x</u>' }],
        }),
      ]),
    );
    for (const raw of ['<script>', '<b>Gold', '<i>it', '<u>x']) expect(out).not.toContain(raw);
    expect(out).toContain('Matched to: Old &lt;script&gt;');
    expect(out).toContain('&lt;b&gt;Gold&lt;/b&gt;: cashback 5%');
    expect(out).toContain('A &amp; &quot;B&quot;: cashback 6%');
    expect(out).toContain('&lt;i&gt;it&#39;s&lt;/i&gt;');
    expect(out).toContain('sport &lt;u&gt;x&lt;/u&gt;');
  });

  it('keeps non-Latin text verbatim and declares UTF-8', () => {
    const out = html(setOf([entry({ name: 'ԲՈՆՈւՍ ՆՈՐ ԳՐԱՆՑՎՈՂՆԵՐԻՆ 🎾' })]));
    expect(out).toContain('ԲՈՆՈւՍ ՆՈՐ ԳՐԱՆՑՎՈՂՆԵՐԻՆ 🎾');
    expect(out).toContain('<meta charset="utf-8">');
  });
});

describe('renderAlert: design constraints (CLAUDE.md, brief §5)', () => {
  it('no shadow, no blur, no radius above 8px', () => {
    const out = html(setOf([entry({ provisional: true })], { complete: false }));
    expect(out).not.toMatch(/box-shadow|backdrop-filter|filter:/);
    const radii = [...out.matchAll(/border-radius:(\d+)px/g)].map((m) => Number(m[1]));
    expect(radii.length).toBeGreaterThan(0);
    for (const r of radii) expect(r).toBeLessThanOrEqual(8);
  });
});

describe('composeAlert', () => {
  const offer = (wagering: number) =>
    makePromotion({
      name: 'Welcome Casino Offer',
      description: 'Get a casino bonus on your first deposit.',
      components: [
        {
          vertical: 'casino',
          answers: { attaches_to: 'deposit', effect: 'deposit_match', reward_form: 'bonus' },
          fields: { wagering_requirement: wagering },
        },
      ],
    });
  const page = (w: number) => itemPage('https://x.am/welcome', [offer(w)]);

  it('produces no email for a first scan or an unchanged scan', () => {
    expect(composeAlert(lastScan([{ pages: [page(35)] }]), { palette })).toBeUndefined();
    expect(
      composeAlert(lastScan([{ pages: [page(35)] }, { pages: [page(35)] }]), { palette }),
    ).toBeUndefined();
  });

  it('produces the email for a significant change', () => {
    const out = composeAlert(lastScan([{ pages: [page(35)] }, { pages: [page(25)] }]), { palette });
    expect(out?.subject).toBe('Competitor update detected — x.am');
    expect(out?.html).toContain('Wagering requirement');
  });

  it('a list-only new card renders through the whole chain', () => {
    const out = composeAlert(
      lastScan([{ pages: [listPage(['A one'])] }, { pages: [listPage(['A one', 'B two'])] }]),
      { palette },
    );
    expect(out?.html).toContain('B two');
  });
});

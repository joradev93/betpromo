/** The line page's tabs (S10h spec §7.1, plan Task 8; Review Focus 4). */
import type { ParsedPromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LineParty } from '@/data/line-view.ts';
import { partyCount, pickTab } from './line-tabs.ts';
import { PartyTab } from './promotion-tab.tsx';

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const promotion: ParsedPromotion = {
  name: 'Welcome',
  raw_text: 'Welcome\nRegister now and receive 70 free spins.',
  verticals: ['casino'],
  starts_on: '2026-11-13',
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'registration', evidence: 'Register now' },
        effect: { value: 'reward', evidence: 'receive 70 free spins' },
        reward_form: { value: 'free_spins', evidence: 'free spins' },
      },
      spins_count: 70,
    },
  ],
};

const rival = (over: Partial<LineParty> = {}): LineParty => ({
  id: 'c-rival',
  label: 'rival.example',
  presence: 'present',
  promotions: [
    {
      id: 'p1',
      name: 'Welcome',
      promotion,
      onLine: [0],
      status: 'active',
      sourceUrl: 'https://www.rival.example/promo',
    },
  ],
  ...over,
});

describe('pickTab', () => {
  const ids = ['you', 'c-rival', 'draft'];
  it('opens the draft on a gap line and your promotions otherwise', () => {
    expect(pickTab(undefined, ids, true)).toBe('draft');
    expect(pickTab(undefined, ids, false)).toBe('you');
  });
  it('opens the tab the address names', () => {
    expect(pickTab('c-rival', ids, true)).toBe('c-rival');
  });
  it('falls back to the default for an unknown tab', () => {
    expect(pickTab('nope', ids, false)).toBe('you');
  });
});

describe('PartyTab', () => {
  it('shows each promotion with why it is on the line, the whole offer and its page', () => {
    const shown = text(renderToStaticMarkup(<PartyTab party={rival()} vertical="casino" />));
    expect(shown).toContain('Why it is on this line');
    expect(shown).toContain('Whole offer');
    expect(shown).toContain('Open on rival.example');
  });

  it('says plainly when you have no promotion on the line', () => {
    const you: LineParty = { id: 'you', label: 'You', promotions: [] };
    expect(text(renderToStaticMarkup(<PartyTab party={you} vertical="casino" />))).toContain(
      'You have no promotion on this line.',
    );
  });

  it('a competitor with no presence shows the honest label, not an empty list', () => {
    const html = renderToStaticMarkup(
      <PartyTab party={rival({ presence: 'absent', promotions: [] })} vertical="casino" />,
    );
    expect(html).toContain('data-honesty="absent-vertical"');
    expect(text(html)).not.toContain('No promotion of theirs');
  });

  it('a competitor not scanned yet says so', () => {
    const html = renderToStaticMarkup(
      <PartyTab party={rival({ presence: 'not_scanned', promotions: [] })} vertical="casino" />,
    );
    expect(text(html)).toContain('not scanned yet');
  });
});

describe('partyCount: never a zero that reads as "offers nothing" (final review)', () => {
  it('counts the promotions of a party that is present, and yours', () => {
    expect(partyCount(rival(), 'casino')).toBe('1');
    expect(partyCount({ id: 'you', label: 'You', promotions: [] }, 'casino')).toBe('0');
  });

  it('says why for a competitor with no presence, not scanned, or not confirmed', () => {
    expect(partyCount(rival({ presence: 'absent', promotions: [] }), 'casino')).toBe('no casino');
    expect(partyCount(rival({ presence: 'not_scanned', promotions: [] }), 'casino')).toBe(
      'not scanned yet',
    );
    expect(partyCount(rival({ presence: 'unknown', promotions: [] }), 'casino')).toBe(
      'not confirmed',
    );
  });
});

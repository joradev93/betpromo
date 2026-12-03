import type { ParsedPromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sheet } from '@/components/ui/sheet.tsx';
import type { DrawerPromotion } from '@/data/promotion-source.ts';
import { PromotionDetail, SourceLink, siteOf } from './promotion-detail.tsx';
import { GamesWarning, LineReason } from './line-reason.tsx';
import { PromotionDrawerView } from './promotion-drawer.tsx';
import { FOLD_CHARS, FOLD_LINES, isLongText } from './source-text.tsx';

const RAW = 'Deposit 50 and get a 100% bonus. Wagering 35x applies to the bonus.';

const parsed: ParsedPromotion = {
  name: 'Welcome bonus',
  raw_text: RAW,
  terms_url: 'https://alpha.example/terms',
  verticals: ['casino'],
  components: [
    {
      vertical: 'casino',
      logic: {
        attaches_to: { value: 'deposit', evidence: 'Deposit 50' },
        effect: { value: 'deposit_match', evidence: 'a 100% bonus' },
      },
      wagering_requirement: 35,
    },
  ],
};

const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const welcome: DrawerPromotion = {
  id: 'p1',
  name: 'Welcome bonus',
  promotion: parsed,
  status: 'active',
  sourceUrl: 'https://www.totogaming.am/promo/welcome',
};
const reload: DrawerPromotion = {
  id: 'p2',
  name: 'Weekly reload',
  promotion: { ...parsed, name: 'Weekly reload', raw_text: 'Weekly reload text' },
};

/** The view inside an open sheet: the dialog context its title and description need. */
function view(props: Partial<Parameters<typeof PromotionDrawerView>[0]>): string {
  return renderToStaticMarkup(
    <Sheet open>
      <PromotionDrawerView
        promotions={[welcome]}
        title="Deposit offer · bonus"
        onSelect={() => undefined}
        {...props}
      />
    </Sheet>,
  );
}

describe('PromotionDetail', () => {
  it('details a read promotion: its stated fields and the verbatim source text', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(text(html)).toContain('Wagering requirement 35x');
    expect(html).toContain(RAW);
    expect(html).toContain('data-vertical="casino"');
  });

  it('links the terms page safely when stated', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(html).toContain('href="https://alpha.example/terms"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain('target="_blank"');
  });

  it('renders no field the promotion does not state', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(html).not.toContain('undefined');
    expect(text(html)).not.toContain('Maximum bonus');
    expect(text(html)).not.toContain('Minimum deposit');
    expect(text(html)).not.toMatch(/ 0\b/);
  });

  it('shows the terms of the whole offer it states: dates, restrictions, eligibility (owner test)', () => {
    const stated: ParsedPromotion = {
      ...parsed,
      currency: 'AMD',
      min_deposit: 1000,
      new_customers_only: true,
      country_restrictions: ['Armenian phone numbers only'],
      starts_on: '2026-11-13',
      ends_on: '2026-12-31',
    };
    const shown = text(renderToStaticMarkup(<PromotionDetail promotion={stated} />));
    expect(shown).toContain('Whole offer');
    expect(shown).toContain('Start date');
    expect(shown).toContain('End date');
    expect(shown).toContain('Country restrictions');
    expect(shown).toContain('Armenian phone numbers only');
    expect(shown).toContain('New customers only');
    expect(shown).toContain('Minimum deposit');
  });

  it('keeps the whole-offer dates in place, saying they are not stated (owner, 2026-12-03)', () => {
    // Every promotion view lists the same terms in the same places, so tabs compare at a glance.
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(text(html)).toContain('Whole offer');
    expect(text(html)).toContain('Start date not stated');
    expect(text(html)).toContain('End date not stated');
    expect(html).toMatch(/data-missing="true"/);
  });

  it('lists component values in the shared order, with key terms not stated in place', () => {
    const shown = text(renderToStaticMarkup(<PromotionDetail promotion={parsed} />));
    expect(shown).toMatch(/Wagering requirement 35x.*Days to use it not stated/);
  });

  it('has no source link: the drawer header carries it', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(text(html)).not.toContain('Open on');
  });

  it('folds a long source text with "Show more"; a short one shows whole, with no button', () => {
    const short = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(short).toContain('data-source-text="open"');
    expect(short).not.toContain('data-source-toggle');
    const long = 'A line of the terms.\n'.repeat(FOLD_LINES + 1);
    const html = renderToStaticMarkup(
      <PromotionDetail promotion={{ ...parsed, raw_text: long }} />,
    );
    expect(html).toContain('data-source-text="folded"');
    expect(html).toContain('line-clamp-6');
    expect(html).toMatch(/<button[^>]*aria-expanded="false"[^>]*>Show more<\/button>/);
    // Folding only hides it: the whole text is in the page.
    expect(html).toContain(long.trim());
    expect(isLongText('x'.repeat(FOLD_CHARS + 1))).toBe(true);
    expect(isLongText(RAW)).toBe(false);
  });
});

describe('SourceLink', () => {
  it('links only a web address', () => {
    expect(renderToStaticMarkup(<SourceLink url="javascript:alert(1)" />)).toBe('');
    expect(renderToStaticMarkup(<SourceLink url="not a url" />)).toBe('');
  });

  it('names the site without "www."', () => {
    expect(siteOf('https://www.totogaming.am/a')).toBe('totogaming.am');
    expect(siteOf('https://promos.adjarabet.am/a?b=1')).toBe('promos.adjarabet.am');
  });
});

describe('PromotionDrawerView', () => {
  it('shows one promotion straight away: name, verticals, status and detail', () => {
    const html = view({});
    expect(html).toContain('Welcome bonus');
    expect(text(html)).toContain('Active');
    expect(html).toContain(RAW);
    expect(html).not.toContain('data-promotion-choice');
  });

  it('puts "Open on <site>" in the header, in a new tab; the terms link stays in the detail', () => {
    const html = view({});
    const header = html.slice(0, html.indexOf('data-slot="sheet-body"'));
    expect(header).toMatch(
      /<a href="https:\/\/www\.totogaming\.am\/promo\/welcome" rel="noopener noreferrer" target="_blank"[^>]*>Open on totogaming\.am/,
    );
    expect(html.slice(html.indexOf('data-slot="sheet-body"'))).toContain(
      'href="https://alpha.example/terms"',
    );
  });

  it('has no source link without a known page', () => {
    expect(text(view({ promotions: [reload] }))).not.toContain('Open on');
  });

  it('lists several promotions by name first, each a button, with no detail yet', () => {
    const html = view({ promotions: [welcome, reload] });
    expect(text(html)).toContain('2 promotions');
    expect(text(html)).toContain('Deposit offer · bonus');
    expect(html.match(/data-promotion-choice="p\d"/g)).toEqual([
      'data-promotion-choice="p1"',
      'data-promotion-choice="p2"',
    ]);
    expect(html).toMatch(/<button[^>]*data-promotion-choice="p1"/);
    expect(html).not.toContain(RAW);
  });

  it('shows the chosen one of several with a way back to the list', () => {
    const html = view({ promotions: [welcome, reload], selectedId: 'p2' });
    expect(html).toContain('Weekly reload text');
    expect(html).not.toContain(RAW);
    expect(text(html)).toContain('All 2 promotions');
    expect(html).toContain('data-promotion-back');
  });

  it('shows no status for a promotion that has none (your own)', () => {
    const html = view({ promotions: [reload] });
    expect(text(html)).not.toContain('Active');
    expect(text(html)).not.toContain('Not seen in the last scan');
    expect(text(html)).not.toContain('Open on');
  });

  it('labels a promotion not seen in the last scan', () => {
    const html = view({ promotions: [{ ...welcome, status: 'pending_removal' }] });
    expect(text(html)).toContain('Not seen in the last scan');
  });
});

describe('LineReason', () => {
  const two: ParsedPromotion = {
    name: 'Welcome',
    raw_text: 'Welcome\nRegister now and receive 70 free spins. Deposit to get a match.',
    verticals: ['casino'],
    components: [
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'registration', evidence: 'Register now' },
          effect: { value: 'reward', evidence: 'receive 70 free spins' },
          reward_form: { value: 'free_spins', evidence: 'free spins' },
        },
      },
      {
        vertical: 'casino',
        logic: {
          attaches_to: { value: 'deposit', evidence: 'Deposit' },
          effect: { value: 'deposit_match', evidence: 'get a match' },
        },
      },
    ],
  };

  it('gives each answer of a component on the line with its evidence quote', () => {
    const shown = text(renderToStaticMarkup(<LineReason promotion={two} onLine={[0]} />));
    expect(shown).toContain('Why it is on this line');
    expect(shown).toContain('Qualifying activity registration «Register now»');
    expect(shown).toContain('Benefit reward «receive 70 free spins»');
    expect(shown).toContain('Reward form free spins «free spins»');
  });

  it('shows no row for an unstated answer', () => {
    const html = renderToStaticMarkup(<LineReason promotion={two} onLine={[0]} />);
    expect(text(html)).not.toContain('Earning condition');
    expect(html).not.toContain('undefined');
  });

  it('names the games a component on the line is for, or says none are stated', () => {
    // Owner decision, 2026-12-02: a line groups offers by how they work, not by game.
    const withGames: ParsedPromotion = {
      ...two,
      components: [{ ...two.components[0], eligible_games: ['Backgammon cash tables'] } as never],
    };
    expect(text(renderToStaticMarkup(<LineReason promotion={withGames} onLine={[0]} />))).toContain(
      'Games Backgammon cash tables',
    );
    expect(text(renderToStaticMarkup(<LineReason promotion={two} onLine={[0]} />))).toContain(
      'Games not stated',
    );
  });

  it('warns at the top of the line when the parties name different games', () => {
    const shown = text(
      renderToStaticMarkup(
        <GamesWarning
          warning={[
            { label: 'You', games: ['Backgammon cash tables'] },
            { label: 'toto.example', games: ['Olympian Legends', 'Hungry Wolf'] },
          ]}
        />,
      ),
    );
    expect(shown).toContain('The promotions on this line are for different games');
    expect(shown).toContain('You: Backgammon cash tables');
    expect(shown).toContain('toto.example: Olympian Legends, Hungry Wolf');
  });

  it('folds a component on another line, named by its own line', () => {
    const html = renderToStaticMarkup(<LineReason promotion={two} onLine={[0]} />);
    expect(html).toContain('<details');
    expect(text(html)).toContain('On another line: Deposit offer · not stated');
  });
});

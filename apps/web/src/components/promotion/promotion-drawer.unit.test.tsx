import type { ParsedPromotion } from '@betpromo/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Sheet } from '@/components/ui/sheet.tsx';
import type { DrawerPromotion } from '@/data/promotion-source.ts';
import { PromotionDetail, SourceLink, siteOf } from './promotion-detail.tsx';
import { PromotionDrawerView } from './promotion-drawer.tsx';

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

  it('opens the source page in a new tab, named by its site', () => {
    const html = renderToStaticMarkup(
      <PromotionDetail promotion={parsed} sourceUrl="https://www.totogaming.am/promo/welcome" />,
    );
    expect(html).toMatch(
      /<a href="https:\/\/www\.totogaming\.am\/promo\/welcome" rel="noopener noreferrer" target="_blank"[^>]*>Open on totogaming\.am/,
    );
    // The terms link stays.
    expect(html).toContain('href="https://alpha.example/terms"');
  });

  it('has no source link without a known page', () => {
    const html = renderToStaticMarkup(<PromotionDetail promotion={parsed} />);
    expect(text(html)).not.toContain('Open on');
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
    expect(text(html)).toContain('Open on totogaming.am');
    expect(html).not.toContain('data-promotion-choice');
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

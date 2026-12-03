import type { Vertical } from '@betpromo/domain';
import { AbsentVertical } from '@/components/honesty/absent-vertical.tsx';
import { LineReason } from '@/components/promotion/line-reason.tsx';
import { PromotionDetail, SourceLink } from '@/components/promotion/promotion-detail.tsx';
import { CARD_CLASS, PromotionHeader } from '@/components/promotion/promotion-layout.tsx';
import type { LineParty, LinePromotion } from '@/data/line-view.ts';
import { NO_COMPETITOR_PROMOTION, NO_OWN } from './copy.ts';

function PromotionCard({
  item,
  whose,
}: {
  readonly item: LinePromotion;
  readonly whose: 'yours' | 'theirs';
}) {
  return (
    <article data-line-promotion={item.id} className={CARD_CLASS}>
      <PromotionHeader
        name={item.name}
        verticals={item.promotion.verticals}
        action={item.sourceUrl === undefined ? null : <SourceLink url={item.sourceUrl} />}
      />
      <LineReason promotion={item.promotion} onLine={item.onLine} />
      <PromotionDetail promotion={item.promotion} whose={whose} />
    </article>
  );
}

/**
 * One party's tab of the line page: each of its promotions on the line in full, with why it sits
 * there. With none: a plain sentence, or the honest label of a competitor that has no presence in
 * the vertical or was not scanned (design brief §7a "Absent ≠ not offered").
 */
export function PartyTab({
  party,
  vertical,
}: {
  readonly party: LineParty;
  readonly vertical: Exclude<Vertical, 'multi'>;
}) {
  if (party.promotions.length > 0) {
    return (
      <div className="grid gap-6">
        {party.promotions.map((p) => (
          <PromotionCard key={p.id} item={p} whose={party.id === 'you' ? 'yours' : 'theirs'} />
        ))}
      </div>
    );
  }
  const empty = (content: React.ReactNode) => (
    <div className="rounded-md bg-surface p-5 text-sm text-secondary shadow-card">{content}</div>
  );
  if (party.id === 'you') return empty(NO_OWN);
  if (party.presence === 'absent') return empty(<AbsentVertical vertical={vertical} />);
  if (party.presence === 'not_scanned')
    return empty(<span className="text-xs text-tertiary">not scanned yet</span>);
  if (party.presence === 'unknown')
    return empty(<span className="text-xs text-tertiary">not confirmed</span>);
  return empty(NO_COMPETITOR_PROMOTION);
}

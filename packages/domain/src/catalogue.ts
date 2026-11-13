/**
 * The promotion catalogue: verticals, products and the 43 types
 * (docs/02-promotion-taxonomy.html, decisions 2, 15, 16, 18).
 */

/**
 * Where a component applies (decision 16). The six taxonomy verticals plus `multi`
 * for a component that applies to more than one product and does not say which
 * (decisions.md worked example; ratified 2026-11-13, S01 Q1).
 */
export const VERTICALS = [
  'sports',
  'casino',
  'live_casino',
  'poker',
  'bingo',
  'virtuals',
  'multi',
] as const;
export type Vertical = (typeof VERTICALS)[number];

/** The operator's product mix (decision 2). */
export const PRODUCTS = ['sports_betting', 'casino', 'live_casino', 'poker', 'bingo'] as const;
export type Product = (typeof PRODUCTS)[number];

/** The 43 types by taxonomy group (decision 15). Names exactly as the taxonomy tables. */
export const TYPE_GROUPS = {
  cross: [
    'welcome_bonus',
    'no_deposit_bonus',
    'reload_bonus',
    'cashback',
    'refer_a_friend',
    'loyalty_vip',
    'leaderboard',
    'tournament',
    'prize_draw',
    'missions_challenges',
    'calendar_promo',
    'payment_method_bonus',
    'happy_hour',
    'birthday_bonus',
    'event_promotion',
  ],
  sports: [
    'boosted_odds',
    'acca_boost',
    'acca_insurance',
    'risk_free_bet',
    'money_back_special',
    'early_payout',
    'bet_builder_boost',
    'live_bet_bonus',
    'best_odds_guaranteed',
    'free_bet_club',
    'profit_boost_token',
  ],
  casino: [
    'free_spins',
    'deposit_match_spins',
    'wager_free_reward',
    'featured_game',
    'prize_drops',
    'jackpot_promo',
    'mystery_reward',
    'bonus_buy_offer',
    'high_roller_bonus',
    'free_play',
  ],
  live_casino: ['game_show_promo', 'live_table_promo'],
  poker: ['rakeback', 'freeroll', 'bad_beat_jackpot'],
  bingo: ['free_bingo_tickets', 'bingo_room_promo'],
} as const;

export type TypeGroup = keyof typeof TYPE_GROUPS;
export type PromotionType = (typeof TYPE_GROUPS)[TypeGroup][number];

export const PROMOTION_TYPES: readonly PromotionType[] = [
  ...TYPE_GROUPS.cross,
  ...TYPE_GROUPS.sports,
  ...TYPE_GROUPS.casino,
  ...TYPE_GROUPS.live_casino,
  ...TYPE_GROUPS.poker,
  ...TYPE_GROUPS.bingo,
];

/** Carries wording that failed to classify. Not one of the 43 and never counted in a subset. */
export const OTHER_TYPE = 'other';
export type ComponentType = PromotionType | typeof OTHER_TYPE;

/** Which type groups each product switches on. Cross-vertical types are always on. */
const GROUPS_BY_PRODUCT: Readonly<Record<Product, readonly TypeGroup[]>> = {
  sports_betting: ['sports'],
  casino: ['casino', 'live_casino'],
  live_casino: ['live_casino'],
  poker: ['poker'],
  bingo: ['bingo'],
};

/**
 * The active subset (decision 18): the only types parsed and compared for this product mix.
 * Sports-only 26, casino-only 27, live-casino-only 17, sports + casino 38, all 43.
 */
export function activeTypes(products: readonly Product[]): ReadonlySet<PromotionType> {
  if (products.length === 0) {
    throw new Error('activeTypes needs at least one product.');
  }
  const groups = new Set<TypeGroup>(['cross']);
  for (const p of products) for (const g of GROUPS_BY_PRODUCT[p]) groups.add(g);
  return new Set(PROMOTION_TYPES.filter((t) => [...groups].some((g) => groupHas(g, t))));
}

function groupHas(group: TypeGroup, type: PromotionType): boolean {
  return (TYPE_GROUPS[group] as readonly PromotionType[]).includes(type);
}

import type { Vertical } from '@betpromo/domain';

/**
 * Colour semantics (design brief §5). Status colours say how something is; vertical colours say
 * which product it belongs to. They never stand in for each other — a violet badge always means
 * casino, never "warning" — and a vertical colour always comes with its text label (§10).
 */
export const STATUS = ['success', 'warning', 'danger', 'info'] as const;
export type Status = (typeof STATUS)[number];

/** Semantic badge: the status colour at 12% behind full-colour text (§7 "Badges"). */
export const STATUS_CLASS: Readonly<Record<Status, string>> = {
  success: 'bg-success/12 text-success',
  warning: 'bg-warning/12 text-warning',
  danger: 'bg-danger/12 text-danger',
  info: 'bg-info/12 text-info',
};

/** Semantic left border of a banner or toast (§6 sub-header banner, §7 toasts). */
export const STATUS_BORDER_CLASS: Readonly<Record<Status, string>> = {
  success: 'border-l-success',
  warning: 'border-l-warning',
  danger: 'border-l-danger',
  info: 'border-l-info',
};

/** Status dot fill (§7 "Status dots"); `neutral` is the grey of a check that did not run. */
export const STATUS_DOT_CLASS: Readonly<Record<Status | 'neutral', string>> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  neutral: 'bg-disabled',
};

const NEUTRAL_VERTICAL = 'border border-subtle bg-elevated text-secondary';

/**
 * Vertical badge colours (§5 "Vertical colours"). cross/multi is neutral; `virtuals` has no
 * colour in the brief and is neutral too until the owner picks one (plan ruling R5).
 */
export const VERTICAL_CLASS: Readonly<Record<Vertical, string>> = {
  sports: 'bg-vertical-sports/12 text-vertical-sports',
  casino: 'bg-vertical-casino/12 text-vertical-casino',
  live_casino: 'bg-vertical-live-casino/12 text-vertical-live-casino',
  poker: 'bg-vertical-poker/12 text-vertical-poker',
  bingo: 'bg-vertical-bingo/12 text-vertical-bingo',
  virtuals: NEUTRAL_VERTICAL,
  multi: NEUTRAL_VERTICAL,
};

/** The words shown with every vertical colour. */
export const VERTICAL_LABEL: Readonly<Record<Vertical, string>> = {
  sports: 'sports',
  casino: 'casino',
  live_casino: 'live casino',
  poker: 'poker',
  bingo: 'bingo',
  virtuals: 'virtuals',
  multi: 'multi-product',
};

/** Every vertical in display order; complete because VERTICAL_LABEL must name each one. */
export const VERTICAL_ORDER = Object.keys(VERTICAL_LABEL) as readonly Vertical[];

import type { Presence } from '@betpromo/compare';
import type { Vertical } from '@betpromo/domain';
import { absentVerticalText } from '@/components/honesty/absent-vertical.tsx';

/**
 * Which tab of the line page is open (S10h spec §7.1): the one the address names (`?tab=`), else
 * the draft on a gap line and the operator's promotions otherwise.
 */
export const DRAFT_TAB = 'draft';
export const YOU_TAB = 'you';

export function pickTab(param: string | undefined, ids: readonly string[], gap: boolean): string {
  if (param !== undefined && ids.includes(param)) return param;
  return gap ? DRAFT_TAB : YOU_TAB;
}

/**
 * What a tab and the header say about a party: how many promotions it has on the line, or, for a
 * competitor that has no presence in the vertical, was not scanned or is not confirmed, why there
 * is no count (design brief §7a: a zero would read as "they offer nothing").
 */
export function partyCount(
  party: {
    readonly id: string;
    readonly label?: string;
    readonly presence?: Presence;
    readonly promotions: readonly unknown[];
  },
  vertical: Exclude<Vertical, 'multi'>,
): string {
  if (party.id === 'you' || party.presence === undefined || party.presence === 'present') {
    return String(party.promotions.length);
  }
  if (party.presence === 'absent') return absentVerticalText(vertical);
  if (party.presence === 'not_scanned') return 'not scanned yet';
  return 'not confirmed';
}

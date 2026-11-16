/**
 * The minimal counter-promotion recommendation (phase S05; owner decision D3 and the 2026-11-16
 * follow-up). One per significant change, shown right under that change, in plain words for
 * readers whose first language is not English. Fixed templates, no model call: a recommendation
 * states only values that are in the change itself, and the email marks each one "Not checked
 * for compliance". Full generation is S09.
 */
import { ROW_NAMES } from '@betpromo/domain';
import type { ChangeEntry, ChangeLine, ChangeSet, Pill } from './changes.ts';
import { sideText, verticalLabel } from './format.ts';
import { PROMOTION_FIELD_KIND } from './significance.ts';

export interface Recommendation {
  readonly promotion_id: string;
  /** The index of the change line it belongs to; absent for the whole offer (new, expired). */
  readonly line?: number;
  readonly text: string;
}

const rowText = (p: Pill): string => ROW_NAMES[p.row].toLowerCase();
const verticalText = (p: Pill): string => verticalLabel(p.vertical).toLowerCase();

/** "similar casino offer (deposit offer)", or "similar offer" when no part applies. */
const similar = (p: Pill | undefined): string =>
  p === undefined ? 'similar offer' : `similar ${verticalText(p)} offer (${rowText(p)})`;

export function recommendationsFor(set: ChangeSet): Recommendation[] {
  return set.entries.flatMap((entry) => forEntry(entry));
}

function forEntry(entry: ChangeEntry): Recommendation[] {
  const id = entry.promotion_id;
  const whole = (text: string): Recommendation[] => [{ promotion_id: id, text }];
  const pill = entry.pills[0];
  switch (entry.status) {
    case 'new':
      return whole(
        pill === undefined
          ? 'We have not read its page yet, so we cannot compare its terms.'
          : `Check if you have a ${similar(pill)}. If not, think about making one.`,
      );
    case 'expired':
      return whole(
        pill === undefined
          ? 'This offer is gone. Check if you still need any offer you made to compete with it.'
          : `This offer is gone. If you have a ${similar(pill)}, now is a good time to promote it.`,
      );
    case 'changed': {
      const lines = entry.lines.map((line, i): Recommendation => ({
        promotion_id: id,
        line: i,
        text: forLine(entry, line),
      }));
      if (entry.first_read === true && pill !== undefined) {
        return [...whole(`Now we know its terms. Check if you have a ${similar(pill)}.`), ...lines];
      }
      if (lines.length === 0 && entry.provisional) {
        return whole('Please confirm or reject this match first. Then decide what to do.');
      }
      return lines;
    }
  }
}

function forLine(entry: ChangeEntry, line: ChangeLine): string {
  if (line.kind === 'component_added') {
    return `Think about adding something similar to your ${verticalText(line.component)} offer.`;
  }
  if (line.kind === 'component_removed') {
    return 'If your offer still has this, tell your players about it.';
  }
  const to = sideText(line, 'to', entry.currency);
  if (to.caption !== undefined) {
    return 'They no longer show this on their page. Look at their page before you act.';
  }
  // A field of the whole offer (end date, minimum deposit) is not tied to one part's row.
  const pill = line.field in PROMOTION_FIELD_KIND ? undefined : (line.component ?? entry.pills[0]);
  return `Check this on your ${similar(pill)}. Theirs is now ${to.text}.`;
}

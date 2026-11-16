// Change → email rendering (S05): significance policy, change set, recommendations, renderer.
import type { AlertInput } from './changes.ts';
import { buildChangeSet } from './changes.ts';
import { recommendationsFor } from './recommendations.ts';
import type { RenderOptions, RenderedAlert } from './render.ts';
import { renderAlert } from './render.ts';

export { buildChangeSet, stillHasRow } from './changes.ts';
export type {
  AlertInput,
  ChangeEntry,
  ChangeLine,
  ChangeSet,
  EntryStatus,
  Pill,
} from './changes.ts';
export { recommendationsFor } from './recommendations.ts';
export type { Recommendation } from './recommendations.ts';
export {
  fieldLabel,
  pillText,
  scanTimeText,
  sideText,
  valueText,
  verticalLabel,
} from './format.ts';
export { escapeHtml, renderAlert } from './render.ts';
export type { RenderOptions, RenderedAlert } from './render.ts';
export {
  DEFAULT_POLICY,
  PROMOTION_FIELD_KIND,
  isSignificant,
  kindOf,
  parsePolicy,
  verdictFor,
} from './significance.ts';
export type { SignificancePolicy, Verdict } from './significance.ts';
export { TOKENS_CSS, loadPalette, parseTokens, verticalColour, withAlpha } from './tokens.ts';
export type { Palette } from './tokens.ts';

/** The whole chain; undefined when no email is due (first scan, or nothing significant). */
export function composeAlert(input: AlertInput, options: RenderOptions): RenderedAlert | undefined {
  const set = buildChangeSet(input);
  return set === undefined ? undefined : renderAlert(set, recommendationsFor(set), options);
}

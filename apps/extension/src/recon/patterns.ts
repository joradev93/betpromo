/** The page patterns of spec stage 07 that a visit showed. They describe how a list was reached. */
import type { PagePattern, Tier } from '@betpromo/manifest';
import { PAGE_PATTERNS } from '@betpromo/manifest';
import type { Observation } from './observation.ts';

export function detectPatterns(obs: Observation, listTier: Tier, paginated = false): PagePattern[] {
  const found = new Set<PagePattern>();
  if (listTier !== 'ssr') found.add('client_rendered');
  if (paginated || obs.signals.load_more) found.add('paginated');
  if (obs.tabs.length >= 2) found.add('tab_filter');
  if (obs.opened.length > 0 || obs.signals.modal) found.add('modal');
  if (obs.signals.drawer) found.add('side_drawer');
  if (obs.signals.login_form) found.add('login_gated');
  if (found.size === 0) found.add('static_grid');
  return PAGE_PATTERNS.filter((p) => found.has(p));
}

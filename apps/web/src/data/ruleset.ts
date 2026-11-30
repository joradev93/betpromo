/**
 * The compliance ruleset the app checks against today: the bundled UKGC and MGA rules and the
 * category map. One place builds it, so the screens and `pnpm compliance:recheck` always agree on
 * the ruleset version a stored result must carry to count. Relative imports only in this folder:
 * scripts load it.
 */
import type { Ruleset } from '@betpromo/compliance';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from '@betpromo/compliance';

export function currentRuleset(): Ruleset {
  return loadRuleset({ regulatory: bundledRegulatoryRules(), categories: bundledCategoryMap() });
}

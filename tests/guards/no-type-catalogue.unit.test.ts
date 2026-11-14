/**
 * Gate G10 retired the 43-type catalogue: promotions are classified by logic answers and rows.
 * No source file may bring back the old catalogue or the temporary logic-* names (plan Task 7),
 * nor the per-row item-page flag retired when list pages stopped feeding logic (2026-11-15).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, sourceFiles } from './source-files.ts';

const RETIRED = [
  'TYPE_GROUPS',
  'PROMOTION_TYPES',
  'activeTypes',
  'TYPE_FIELD_NAMES',
  'TYPE_FIELDS',
  'OTHER_TYPE',
  'parseLogicPromotion',
  'logicPromotionInputSchema',
  'LogicPromotion',
  'LogicComponent',
  // List pages only find promotions (2026-11-15): every listed promotion needs its own page.
  'needsItemPage',
];

const SELF = 'tests/guards/no-type-catalogue.unit.test.ts';

describe('the retired type catalogue', () => {
  it.each(RETIRED)('no source file uses %s', (name) => {
    const users = sourceFiles()
      .filter((f) => f !== SELF && (f.startsWith('packages/') || f.startsWith('scripts/')))
      .filter((f) => new RegExp(`\\b${name}\\b`).test(readFileSync(join(REPO_ROOT, f), 'utf8')));
    expect(users).toEqual([]);
  });
});

/**
 * The operator's generation limits on real Postgres (backlog design 2026-12-01, item 2): one row,
 * every limit optional, numbers read back as numbers, and the conflicts with an active own
 * maximum-wagering rule named for the settings form.
 */
import { loadRuleset } from '@betpromo/compliance';
import { parsePromotion } from '@betpromo/domain';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import {
  loadGenerationLimits,
  loadGenerationLimitsView,
  saveGenerationLimits,
} from './generation-limits.ts';
import { insertOwnRule } from './own-rules.ts';

const NOW = new Date('2026-12-01T10:00:00Z');

let client: Client;
let drop: () => Promise<void>;

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10c_generation_limits'));
});

afterAll(async () => {
  await drop();
});

describe('generation limits', () => {
  it('no row yet: no limit at all', async () => {
    expect(await loadGenerationLimits(client)).toEqual({});
  });

  it('saves every limit and reads them back as numbers', async () => {
    const all = {
      min_wagering: 20,
      max_wagering: 35.5,
      max_bonus: { amount: 500, currency: 'GBP' },
      max_match_percent: 100,
      max_free_spins: 50,
    };
    expect(await saveGenerationLimits(client, all, NOW)).toEqual(all);
    expect(await loadGenerationLimits(client)).toEqual(all);
    const { rows } = await client.query('SELECT count(*)::int AS n FROM generation_limits');
    expect(rows[0]).toEqual({ n: 1 });
  });

  it('saving fewer limits clears the others: blank means no limit', async () => {
    await saveGenerationLimits(client, { max_wagering: 30 }, NOW);
    expect(await loadGenerationLimits(client)).toEqual({ max_wagering: 30 });
    await saveGenerationLimits(client, {}, NOW);
    expect(await loadGenerationLimits(client)).toEqual({});
  });

  it('refuses limits that do not make sense and keeps what was stored', async () => {
    await saveGenerationLimits(client, { max_free_spins: 40 }, NOW);
    await expect(
      saveGenerationLimits(client, { min_wagering: 40, max_wagering: 35 }, NOW),
    ).rejects.toThrow();
    await expect(saveGenerationLimits(client, { max_free_spins: 0 }, NOW)).rejects.toThrow();
    expect(await loadGenerationLimits(client)).toEqual({ max_free_spins: 40 });
  });

  it('the view names an active own wagering rule below the lowest wagering, and a currency', async () => {
    await saveGenerationLimits(client, { min_wagering: 40 }, NOW);
    const rule = loadRuleset({
      internal: [
        {
          id: 'OWN-001',
          jurisdiction: 'internal',
          template: 'MAX_WAGERING',
          value: { max: 35 },
          applies_to: 'any component with a wagering requirement',
          verticals: 'all',
          severity: 'hard',
          text: 'Wagering must not exceed 35x.',
          verified_on: '2026-12-01',
          verified_by: 'owner@acme.example',
          status: 'active',
          document: 'Acme promotional policy v3',
          url: 'https://acme.example/policy',
        },
      ],
    }).rules[0];
    await insertOwnRule(client, rule as never, NOW);
    await client.query(
      `INSERT INTO own_promotions (id, source, source_ref, promotion, added_at, updated_at)
       VALUES ('own-1', 'website', 'https://acme.example/promos', $1, now(), now())`,
      [
        JSON.stringify(
          parsePromotion({
            name: 'Welcome',
            raw_text: 'Welcome\nDeposit 20 EUR.',
            currency: 'EUR',
            min_deposit: 20,
            components: [{ vertical: 'casino', logic: {} }],
          }),
        ),
      ],
    );
    expect(await loadGenerationLimitsView(client)).toEqual({
      limits: { min_wagering: 40 },
      conflicts: [{ limit: 'min_wagering', rule_id: 'OWN-001', max: 35 }],
      currency: 'EUR',
      wageringRules: [{ id: 'OWN-001', max: 35 }],
    });
  });
});

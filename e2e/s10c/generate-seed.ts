/**
 * Helpers for the S10c generate suite on top of the S10b seeds (e2e/s10b/seed.ts): an operator's
 * own rule written with the product's own storage (`nextOwnRuleId`, `insertOwnRule`) and the
 * re-check a save on /settings runs (`recheckStaleGenerated`), and reads of
 * what the screens wrote. Test data only.
 */
import type { Rule } from '@betpromo/compliance';
import { CHAT_MODEL } from '@betpromo/domain';
import pg from 'pg';
import { createBatch, recheckStaleGenerated } from '../../apps/web/src/data/generation-store.ts';
import { insertOwnRule, nextOwnRuleId } from '../../apps/web/src/data/own-rules.ts';
import { withLatestRuleset } from '../../apps/web/src/data/ruleset.ts';
import { e2eDatabaseUrl } from '../../db/e2e.ts';

async function withClient<T>(fn: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: e2eDatabaseUrl() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

/** The operator's own rule from docs/compliance-rules.md: never more than 35x wagering. */
export async function addWageringRule(max: number): Promise<{ readonly id: string }> {
  return addOwnRule({
    template: 'MAX_WAGERING',
    value: { max },
    applies_to: 'any component with a wagering requirement',
    text: `We never exceed ${String(max)}x wagering.`,
  });
}

/**
 * An own rule of any kind, saved as /settings saves it, then the re-check a save runs. With
 * `recheck: false` the re-check is left out, so the stored results of generated promotions stay
 * stale until a screen checks them again.
 */
export async function addOwnRule(
  fields: Pick<Rule, 'template' | 'value' | 'applies_to' | 'text'>,
  { recheck = true }: { readonly recheck?: boolean } = {},
): Promise<{ readonly id: string }> {
  return withClient(async (client) => {
    const id = await nextOwnRuleId(client);
    const rule = {
      id,
      jurisdiction: 'internal',
      verticals: 'all',
      severity: 'hard',
      document: 'Acme promotional policy v3',
      url: 'https://acme.example/policy',
      verified_on: new Date().toISOString().slice(0, 10),
      verified_by: 'e2e@betpromo.test',
      status: 'active',
      ...fields,
    } as Rule;
    const now = new Date();
    await insertOwnRule(client, rule, now);
    if (!recheck) return { id };
    // As a save on /settings does: every generated promotion is checked again under the new rules.
    await withLatestRuleset(client, (ruleset) =>
      recheckStaleGenerated(client, { ruleset, today: now.toISOString().slice(0, 10), now }),
    );
    return { id };
  });
}

export async function query<T extends pg.QueryResultRow>(
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return withClient(async (client) => (await client.query<T>(sql, params)).rows);
}

/** Clicks on each disabled export option, as stored. */
export async function demandSignals(): Promise<Record<string, number>> {
  const rows = await query<{ option_id: string; n: number }>(
    `SELECT option_id, count(*)::int AS n FROM demand_signals GROUP BY option_id`,
  );
  return Object.fromEntries(rows.map((r) => [r.option_id, r.n]));
}

/** One batch made by the product's own generator, as the Generate button makes it. */
export async function generateBatch(count = 3): Promise<{ readonly promotionId: string }> {
  return withClient(async (client) => {
    const now = new Date();
    const batch = await withLatestRuleset(client, (ruleset) =>
      createBatch(
        client,
        { count, verticals: ['casino'], stance: 'conservative' },
        { ruleset, today: now.toISOString().slice(0, 10), now },
      ),
    );
    const first = batch.promotions[0];
    if (first === undefined) throw new Error('the generator produced nothing');
    return { promotionId: first.id };
  });
}

/** The stored promotion of a generated promotion, as JSON. */
export async function storedPromotion(id: string): Promise<unknown> {
  const [row] = await query<{ promotion: unknown }>(
    `SELECT promotion FROM generated_promotions WHERE id = $1`,
    [id],
  );
  return row?.promotion;
}

/**
 * Removes the saved generation limits. The S10b seed does not empty `generation_limits`, so the
 * suite that sets limits clears them before and after itself.
 */
export async function clearGenerationLimits(): Promise<void> {
  await query('DELETE FROM generation_limits');
}

/** The names of the newest batch's promotions whose reasons hold a reason matching `reason`. */
export async function newestBatchWith(reason: Record<string, unknown>): Promise<string[]> {
  const rows = await query<{ name: string }>(
    `SELECT p.promotion ->> 'name' AS name FROM generated_promotions p
      WHERE p.batch_id = (SELECT max(id) FROM generation_batches)
        AND p.reasons @> $1::jsonb
      ORDER BY p.position`,
    [JSON.stringify([reason])],
  );
  return rows.map((r) => r.name);
}

/**
 * Records chat spend for today, as model calls of the AI chat would (S10g): one settled call of
 * `usd`. From 80% of the day limit the screen warns; at the limit the rule-based chat answers.
 * `clearChatSpend` takes it away again.
 */
export async function spendOnChatToday(usd: number): Promise<void> {
  await query(
    `INSERT INTO ai_calls (feature, at, model, state, cost_usd, worst_case)
     VALUES ('generation_chat', now(), $1, 'settled', $2, false)`,
    [CHAT_MODEL, usd],
  );
}

/** Removes every recorded chat model call, so the chat is within its limits again. */
export async function clearChatSpend(): Promise<void> {
  await query('DELETE FROM ai_calls');
}

/**
 * The line page of the newest stored draft named `name`, on its draft tab (S10h: the line page
 * replaced /generate/<id>), and that draft's id.
 */
export async function draftPage(
  name: string,
): Promise<{ readonly path: string; readonly id: string }> {
  const [row] = await query<{ id: string; v: string; r: string; f: string }>(
    `SELECT id::text AS id, origin ->> 'vertical' AS v, origin ->> 'row' AS r,
            origin ->> 'form' AS f
       FROM generated_promotions WHERE promotion ->> 'name' = $1
      ORDER BY created_at DESC, id DESC LIMIT 1`,
    [name],
  );
  if (row === undefined) throw new Error(`no draft named ${name}`);
  return { path: `/compare/${row.v}/${row.r}/${row.f}?tab=draft`, id: row.id };
}

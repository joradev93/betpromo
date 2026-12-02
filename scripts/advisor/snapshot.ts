/**
 * `pnpm advisor:snapshot`: everything the promo advisor skill (.claude/skills/promo-advisor) reviews,
 * in one JSON file. Read-only: the whole read runs in a READ ONLY transaction, so nothing is
 * re-checked, re-computed into the database or written. No model call.
 *
 * The file holds:
 * - the workspace (active verticals, jurisdictions);
 * - the /compare result exactly as the screen builds it (`loadCompareView`);
 * - every promotion /compare reads (own, and active parsed competitor promotions), each with the
 *   comparison line every component computes to (`rowOf` + reward form), beside the promotion,
 *   never inside it;
 * - every generated promotion with its origin, reasons, compliance result and full chat (reply,
 *   steps, reasoning summary, drafts, notices, patch);
 * - for each generated promotion, the own and competitor promotions that already have a component
 *   on the same line in the same vertical (`sameLine`) or on the same row with another form
 *   (`sameRow`): duplicate candidates, not verdicts;
 * - the chat's model-call totals.
 *
 * Usage: pnpm advisor:snapshot [--out <file>]. Default file: .claude/advisor/snapshot.json
 * (git-ignored, and outside the source scan of tests/guards: the file holds model ids). Prints
 * the path and a one-line count.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { ParsedPromotion, Vertical } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
import pg from 'pg';
import { databaseUrl } from '../../db/config.ts';
import { loadCompareView } from '../../apps/web/src/data/compare-view.ts';
import { loadCompetitorDetail, loadCompetitors } from '../../apps/web/src/data/competitors.ts';
import { listBatches, loadBatch, loadChat } from '../../apps/web/src/data/generation-store.ts';
import { loadOwnPromotions, parseStoredPromotion } from '../../apps/web/src/data/own.ts';
import { loadWorkspace } from '../../apps/web/src/data/workspace.ts';

interface ComponentLine {
  readonly component: number;
  readonly vertical: Vertical;
  readonly row: string;
  readonly rowName: string;
  readonly form: string;
  /** `${row}:${form}`, the key /compare uses for a line. */
  readonly lineKey: string;
}

interface Reviewed {
  readonly party: string;
  /** 'you' or the competitor's domain. */
  readonly partyLabel: string;
  readonly id: string;
  readonly name: string;
  readonly sourceUrl?: string;
  readonly lines: readonly ComponentLine[];
  readonly promotion: ParsedPromotion;
}

interface Match {
  readonly party: string;
  readonly partyLabel: string;
  readonly id: string;
  readonly name: string;
  readonly vertical: Vertical;
  readonly lineKey: string;
  /** Which component of the generated promotion it matches. */
  readonly generatedComponent: number;
}

function linesOf(promotion: ParsedPromotion): ComponentLine[] {
  return promotion.components.map((c, i) => {
    const row = rowOf(c.logic);
    const form = c.logic.reward_form?.value ?? 'not_stated';
    return {
      component: i,
      vertical: c.vertical,
      row,
      rowName: ROW_NAMES[row],
      form,
      lineKey: `${row}:${form}`,
    };
  });
}

function matches(generated: readonly ComponentLine[], library: readonly Reviewed[]) {
  const sameLine: Match[] = [];
  const sameRow: Match[] = [];
  for (const g of generated) {
    if (g.row === 'unclassified' || g.row === 'no_matching_row') continue;
    for (const p of library) {
      for (const l of p.lines) {
        if (l.vertical !== g.vertical || l.row !== g.row) continue;
        const match = {
          party: p.party,
          partyLabel: p.partyLabel,
          id: p.id,
          name: p.name,
          vertical: l.vertical,
          lineKey: l.lineKey,
          generatedComponent: g.component,
        };
        (l.form === g.form ? sameLine : sameRow).push(match);
      }
    }
  }
  return { sameLine, sameRow };
}

function outPath(): string {
  const i = process.argv.indexOf('--out');
  const given = i === -1 ? undefined : process.argv[i + 1];
  return resolve(given ?? '.claude/advisor/snapshot.json');
}

const client = new pg.Client({ connectionString: databaseUrl() });
await client.connect();
try {
  await client.query('BEGIN READ ONLY');
  const now = new Date();
  const workspace = await loadWorkspace(client);
  if (workspace === undefined) {
    console.error('No workspace yet: finish onboarding first.');
    process.exitCode = 1;
  } else {
    const compareView = await loadCompareView(client, workspace, now);

    const library: Reviewed[] = (await loadOwnPromotions(client)).map((p) => ({
      party: 'you',
      partyLabel: 'you',
      id: p.id,
      name: p.promotion.name,
      lines: linesOf(p.promotion),
      promotion: p.promotion,
    }));
    const notCompared: { party: string; id: string; name: string; why: string }[] = [];
    // `party` here is the competitor's domain.
    for (const competitor of await loadCompetitors(client, workspace, now)) {
      const detail = await loadCompetitorDetail(client, competitor.id, workspace.verticals);
      for (const r of detail.records) {
        if (r.status !== 'active' || r.promotion === undefined) {
          notCompared.push({
            party: competitor.domain,
            id: r.id,
            name: r.name,
            why: r.status !== 'active' ? r.status : 'seen only on a list, never parsed',
          });
          continue;
        }
        const promotion = parseStoredPromotion(r.promotion);
        const sourceUrl = detail.sources[r.id];
        library.push({
          party: competitor.id,
          partyLabel: competitor.domain,
          id: r.id,
          name: r.name,
          ...(sourceUrl === undefined ? {} : { sourceUrl }),
          lines: linesOf(promotion),
          promotion,
        });
      }
    }

    const batches = [];
    for (const summary of await listBatches(client)) {
      const batch = await loadBatch(client, summary.id);
      if (batch === undefined) continue;
      const promotions = [];
      for (const p of batch.promotions) {
        const lines = linesOf(p.promotion);
        promotions.push({
          ...p,
          lines,
          alreadyCovered: matches(lines, library),
          chat: await loadChat(client, p.id),
        });
      }
      batches.push({ ...batch, promotions });
    }

    const { rows: calls } = await client.query<{
      model: string;
      calls: number;
      failed: number;
      cost_usd: string;
    }>(
      `SELECT model, count(*)::int AS calls, count(*) FILTER (WHERE error IS NOT NULL)::int AS failed,
              sum(cost_usd)::text AS cost_usd
         FROM ai_calls WHERE feature = 'generation_chat' GROUP BY model ORDER BY model`,
    );

    const snapshot = {
      takenAt: now.toISOString(),
      workspace,
      compare: compareView.result,
      competitors: compareView.competitors,
      promotions: library,
      notCompared,
      generation: batches,
      chatModelCalls: calls,
    };
    const file = outPath();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${JSON.stringify(snapshot, null, 2)}\n`);
    const generated = batches.reduce((n, b) => n + b.promotions.length, 0);
    console.log(file);
    console.log(
      `own ${library.filter((p) => p.party === 'you').length} · competitor ${library.filter((p) => p.party !== 'you').length} · not compared ${notCompared.length} · batches ${batches.length} · generated ${generated}`,
    );
  }
  await client.query('ROLLBACK');
} finally {
  await client.end();
}

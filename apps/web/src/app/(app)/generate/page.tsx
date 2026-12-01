import { verticalLabel } from '@betpromo/alert/format';
import { ROW_NAMES } from '@betpromo/domain';
import type { Metadata } from 'next';
import Link from 'next/link';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { shownCompliance } from '@/data/generated-compliance.ts';
import type { BatchSummary, BatchView } from '@/data/generation-store.ts';
import {
  listBatches,
  loadBatch,
  loadGenerationInput,
  recheckStaleForScreens,
} from '@/data/generation-store.ts';
import type { Workspace } from '@/data/workspace.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { cn } from '@/lib/cn.ts';
import type { BatchRow } from './batch-table.tsx';
import { BatchTable } from './batch-table.tsx';
import {
  EARLIER_TITLE,
  EMPTY_TEXT,
  EMPTY_TITLE,
  GENERATE_SUB,
  GENERATE_TITLE,
  LINE_BATCH,
  NO_COMPETITOR_DATA,
  NO_OWN_PROMOTIONS,
  NO_PRODUCTS,
  RESULT_TITLE,
  batchSettingsText,
  promotionsText,
} from './copy.ts';
import type { FormDefaults } from './generate-form.tsx';
import { GenerateForm } from './generate-form.tsx';

export const metadata: Metadata = { title: 'Generate — BetPromoAI' };
export const dynamic = 'force-dynamic';

/** "1 Dec 2026, 09:00 UTC", in UTC so every viewer reads the same time. */
const WHEN = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'UTC',
});
const whenText = (iso: string): string => `${WHEN.format(new Date(iso))} UTC`;

/** The batch's products, or the one line a one-line batch was generated for. */
const productsText = (batch: Pick<BatchSummary, 'settings'>): string => {
  const { line } = batch.settings;
  return line === undefined
    ? batch.settings.verticals.map(verticalLabel).join(', ')
    : LINE_BATCH(`${ROW_NAMES[line.row]} (${verticalLabel(line.vertical)})`);
};

interface Data {
  readonly workspace: Workspace;
  readonly batches: readonly BatchSummary[];
  readonly shown?: { readonly batch: BatchView; readonly rows: readonly BatchRow[] };
  /** A competitor promotion has been read in the operator's products. */
  readonly hasCompetitorData: boolean;
  /** The operator has promotions of their own in their products. */
  readonly hasOwnPromotions: boolean;
}

/**
 * Generate promotions (design brief screen 15, spec stage 13): the settings row and one button,
 * then the newest batch (or the one chosen in `?batch=`) as a table, and the earlier batches.
 * Compliance per row is the stored result: stale results are checked again (mechanical rules, no
 * model call) under the re-check lock before the page reads them (`recheckStaleForScreens`).
 */
export default async function GeneratePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string; readonly batch?: string }>;
}) {
  await awaitDelay(searchParams);
  const { batch: chosen } = await searchParams;
  const now = new Date();
  const client = await dbPool().connect();
  let data: Data | undefined;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace !== undefined) {
      const batches = await listBatches(client);
      const ruleset = await recheckStaleForScreens(client, now);
      // An unknown `?batch=` falls back to the newest batch.
      const newest = batches[0]?.id;
      const batch =
        (chosen === undefined ? undefined : await loadBatch(client, chosen, { ruleset })) ??
        (newest === undefined ? undefined : await loadBatch(client, newest, { ruleset }));
      let shown: Data['shown'];
      if (batch !== undefined) {
        const rows: BatchRow[] = batch.promotions.map((p) => ({
          id: p.id,
          origin: p.origin,
          promotion: p.promotion,
          report: shownCompliance(p.compliance),
        }));
        shown = { batch, rows };
      }
      const input =
        workspace.verticals.length === 0
          ? undefined
          : await loadGenerationInput(
              client,
              workspace,
              { count: 1, verticals: workspace.verticals, stance: 'conservative' },
              now,
            );
      // No products means nothing is read: no competitor promotion and no own one counts.
      data = {
        workspace,
        batches,
        ...(shown === undefined ? {} : { shown }),
        hasCompetitorData: input?.competitors.some((c) => c.promotions.length > 0) === true,
        hasOwnPromotions: input !== undefined && input.own.length > 0,
      };
    }
  } finally {
    client.release();
  }

  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-bold tracking-tight">{GENERATE_TITLE}</h1>
        <p className="text-small text-tertiary">{GENERATE_SUB}</p>
      </header>
      {data === undefined ? <NoWorkspace /> : <GenerateBody data={data} />}
    </div>
  );
}

function defaultsOf(data: Data): FormDefaults {
  // A one-line batch (from /compare) asks for one promotion of one product: it sets the stance
  // only, never how many or which products the settings row offers.
  const last = data.batches.find((b) => b.settings.line === undefined)?.settings;
  return {
    count: last?.count ?? 5,
    verticals: last?.verticals ?? data.workspace.verticals,
    stance: data.batches[0]?.settings.stance ?? 'conservative',
  };
}

function GenerateBody({ data }: { readonly data: Data }) {
  const { workspace, shown, batches } = data;
  // First run: nothing to pitch against, or no promotions of the operator's own to find gaps in.
  const note = !data.hasCompetitorData
    ? NO_COMPETITOR_DATA
    : !data.hasOwnPromotions
      ? NO_OWN_PROMOTIONS
      : undefined;
  return (
    <>
      {workspace.verticals.length === 0 ? (
        <p className="rounded-md bg-surface p-5 text-sm text-tertiary shadow-card">
          <Link href="/settings" className="text-accent-text underline">
            {NO_PRODUCTS}
          </Link>
        </p>
      ) : (
        <GenerateForm products={workspace.verticals} defaults={defaultsOf(data)} />
      )}
      {note === undefined ? null : (
        <div
          data-testid="first-run"
          className="rounded-md border-l-4 border-l-info bg-surface p-4 text-small text-secondary shadow-card"
        >
          {note}
        </div>
      )}
      {shown === undefined ? (
        <div
          data-testid="generate-empty"
          className="grid gap-1 rounded-md bg-surface p-8 text-center shadow-card"
        >
          <p className="text-sm font-medium text-secondary">{EMPTY_TITLE}</p>
          <p className="text-small text-tertiary">{EMPTY_TEXT}</p>
        </div>
      ) : (
        <section className="grid gap-3" aria-labelledby="generated-title">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="generated-title" className="text-base font-bold">
              {RESULT_TITLE}
            </h2>
            <p className="text-xs text-tertiary" data-testid="shown-batch">
              {`${whenText(shown.batch.createdAt)} · ${batchSettingsText(
                shown.batch.settings.count,
                shown.batch.promotions.length,
                productsText(shown.batch),
                shown.batch.settings.stance,
              )}`}
            </p>
          </div>
          <BatchTable rows={shown.rows} jurisdictions={workspace.jurisdictions} />
        </section>
      )}
      {batches.length > 1 ? (
        <section className="grid gap-3" aria-labelledby="earlier-title">
          <h2 id="earlier-title" className="text-base font-bold">
            {EARLIER_TITLE}
          </h2>
          <ul data-testid="batches" className="rounded-md bg-surface shadow-card">
            {batches.map((b) => {
              const current = b.id === shown?.batch.id;
              return (
                <li key={b.id} className="border-b border-subtle last:border-b-0">
                  <Link
                    href={`/generate?batch=${b.id}`}
                    aria-current={current ? 'true' : undefined}
                    className={cn(
                      'flex items-center justify-between gap-4 px-4 py-3 text-sm transition-colors duration-150 ease-out hover:bg-elevated',
                      current ? 'border-l-2 border-l-accent bg-elevated' : '',
                    )}
                  >
                    <span className="font-medium text-primary">{whenText(b.createdAt)}</span>
                    <span className="text-tertiary">
                      {`${promotionsText(b.promotions)} · ${productsText(b)} · ${b.settings.stance}`}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </>
  );
}

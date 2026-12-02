import { verticalLabel } from '@betpromo/alert/format';
import type { Metadata } from 'next';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { loadCapture } from '@/data/capture.ts';
import { loadGenerationLimitsView } from '@/data/generation-limits.ts';
import { loadSavedStance } from '@/data/generation-store.ts';
import { loadOwnRuleViews } from '@/data/own-rules.ts';
import { loadCompetitorRemovals } from '@/data/settings.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { ruleFieldOptions } from '@/own-rules/record.ts';
import { AddCompetitor } from './add-competitor.tsx';
import type { CompetitorItem } from './competitor-list.tsx';
import { CompetitorList } from './competitor-list.tsx';
import { GenerationLimitsForm } from './generation-limits.tsx';
import {
  COMPETITORS_SUB,
  COMPETITORS_TITLE,
  NO_COMPETITORS,
  PRODUCTS_SUB,
  PRODUCTS_TITLE,
  SETTINGS_SUB,
  SETTINGS_TITLE,
  STANCE_SUB,
  STANCE_TITLE,
} from './copy.ts';
import { LIMITS_SUB, LIMITS_TITLE } from './limits-copy.ts';
import { formOfLimits } from './limits-form.ts';
import { OwnRules } from './own-rules.tsx';
import { ProductsForm } from './products-form.tsx';
import { StanceForm } from './stance-form.tsx';

export const metadata: Metadata = { title: 'Settings — BetPromoAI' };
export const dynamic = 'force-dynamic';

/** "20 Nov 2026", in UTC so every viewer reads the same day. */
const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/**
 * Settings (S10c, design brief screen 18): the product mix (an added product raises the re-scan
 * banner, spec stage 02), the competitors, which can be added after onboarding and removed with a
 * dialog that names what is destroyed (decision 25), and the operator's own compliance rules.
 */
export default async function SettingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const client = await dbPool().connect();
  let data;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace !== undefined) {
      const capture = await loadCapture(client);
      const removals = new Map((await loadCompetitorRemovals(client)).map((r) => [r.id, r]));
      // Both lists read the enabled scan targets; a competitor added between the two reads
      // shows on the next load.
      const competitors = capture.competitors.flatMap((c): CompetitorItem[] => {
        const removal = removals.get(c.id);
        if (removal === undefined) return [];
        return [
          {
            id: c.id,
            domain: c.domain,
            ...(c.url === undefined ? {} : { url: c.url }),
            promotions: removal.promotions,
            changes: removal.changes,
            ...(removal.historyStart === undefined
              ? {}
              : { historySince: DAY.format(removal.historyStart) }),
          },
        ];
      });
      data = {
        workspace,
        competitors,
        ...(await loadOwnRuleViews(client)),
        limits: await loadGenerationLimitsView(client),
        stance: await loadSavedStance(client),
      };
    }
  } finally {
    client.release();
  }
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-bold tracking-tight">{SETTINGS_TITLE}</h1>
        <p className="text-small text-tertiary">{SETTINGS_SUB}</p>
      </header>
      {data === undefined ? (
        <NoWorkspace />
      ) : (
        <>
          <section
            aria-labelledby="settings-products"
            className="grid gap-4 rounded-md bg-surface p-5 shadow-card"
          >
            <div className="grid gap-1">
              <h2 id="settings-products" className="text-base font-bold">
                {PRODUCTS_TITLE}
              </h2>
              <p className="text-small text-tertiary">{PRODUCTS_SUB}</p>
            </div>
            <ProductsForm saved={data.workspace.products} />
          </section>
          <section
            aria-labelledby="settings-competitors"
            className="grid gap-4 rounded-md bg-surface p-5 shadow-card"
          >
            <div className="flex items-start justify-between gap-6">
              <div className="grid gap-1">
                <h2 id="settings-competitors" className="text-base font-bold">
                  {COMPETITORS_TITLE}
                </h2>
                <p className="text-small text-tertiary">{COMPETITORS_SUB}</p>
              </div>
              <AddCompetitor
                count={data.competitors.length}
                limit={data.workspace.competitorLimit}
              />
            </div>
            {data.competitors.length === 0 ? (
              <p className="text-sm text-tertiary">{NO_COMPETITORS}</p>
            ) : (
              <CompetitorList competitors={data.competitors} />
            )}
          </section>
          <section
            id="own-rules"
            aria-labelledby="settings-rules"
            className="grid gap-4 rounded-md bg-surface p-5 shadow-card"
          >
            <OwnRules
              rules={data.rules}
              unreadable={data.unreadable}
              fieldOptions={ruleFieldOptions()}
              products={data.workspace.verticals.map((v) => ({
                value: v,
                label: verticalLabel(v),
              }))}
            />
          </section>
          <section
            id="generation-limits"
            aria-labelledby="settings-limits"
            className="grid gap-4 rounded-md bg-surface p-5 shadow-card"
          >
            <div className="grid gap-1">
              <h2 id="settings-limits" className="text-base font-bold">
                {LIMITS_TITLE}
              </h2>
              <p className="text-small text-tertiary">{LIMITS_SUB}</p>
            </div>
            <GenerationLimitsForm
              saved={formOfLimits(data.limits.limits, data.limits.currency)}
              wageringRules={data.limits.wageringRules}
            />
          </section>
          <section
            id="stance"
            aria-labelledby="settings-stance"
            className="grid gap-4 rounded-md bg-surface p-5 shadow-card"
          >
            <div className="grid gap-1">
              <h2 id="settings-stance" className="text-base font-bold">
                {STANCE_TITLE}
              </h2>
              <p className="text-small text-tertiary">{STANCE_SUB}</p>
            </div>
            <StanceForm saved={data.stance} />
          </section>
        </>
      )}
    </div>
  );
}

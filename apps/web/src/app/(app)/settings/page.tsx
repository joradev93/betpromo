import type { Metadata } from 'next';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { loadCapture } from '@/data/capture.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { AddCompetitor } from './add-competitor.tsx';
import {
  COMPETITORS_SUB,
  COMPETITORS_TITLE,
  NO_COMPETITORS,
  PRODUCTS_SUB,
  PRODUCTS_TITLE,
  SETTINGS_SUB,
  SETTINGS_TITLE,
} from './copy.ts';
import { ProductsForm } from './products-form.tsx';

export const metadata: Metadata = { title: 'Settings — BetPromoAI' };
export const dynamic = 'force-dynamic';

/**
 * Settings (S10c, design brief screen 18): the product mix (an added product raises the re-scan
 * banner, spec stage 02) and the competitors, which can be added after onboarding. Removing a
 * competitor and the operator's own compliance rules are not built yet.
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
    data = workspace === undefined ? undefined : { workspace, capture: await loadCapture(client) };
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
                count={data.capture.competitors.length}
                limit={data.workspace.competitorLimit}
              />
            </div>
            {data.capture.competitors.length === 0 ? (
              <p className="text-sm text-tertiary">{NO_COMPETITORS}</p>
            ) : (
              <ul className="divide-y divide-subtle" data-testid="settings-competitors">
                {data.capture.competitors.map((c) => (
                  <li key={c.id} className="flex h-11 items-center gap-4 text-sm">
                    <span className="font-mono text-primary">{c.domain}</span>
                    {c.url === undefined ? null : (
                      <span className="truncate text-xs text-tertiary">{c.url}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

import { rulesetVersion } from '@betpromo/compliance';
import type { Metadata } from 'next';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import type { OwnCompliance } from '@/data/compliance.ts';
import { loadCompliance } from '@/data/compliance.ts';
import { currentRuleset } from '@/data/ruleset.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { ComplianceList } from './compliance-list.tsx';

export const metadata: Metadata = { title: 'Compliance — BetPromoAI' };
export const dynamic = 'force-dynamic';

export default async function CompliancePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const client = await dbPool().connect();
  let data:
    | { items: readonly OwnCompliance[]; flags: number; jurisdictions: readonly string[] }
    | undefined;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace !== undefined) {
      const version = rulesetVersion(currentRuleset());
      const { items, flags } = await loadCompliance(client, workspace, version);
      data = { items, flags, jurisdictions: workspace.jurisdictions };
    }
  } finally {
    client.release();
  }
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-semibold tracking-tight">Compliance review</h1>
        <p className="text-small text-tertiary">
          Your own promotions, checked against cited rules for your licence jurisdictions.
        </p>
      </header>
      {data === undefined ? (
        <NoWorkspace />
      ) : (
        <ComplianceList items={data.items} jurisdictions={data.jurisdictions} flags={data.flags} />
      )}
    </div>
  );
}

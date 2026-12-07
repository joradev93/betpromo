import { rulesetVersion } from '@betpromo/compliance';
import type { Metadata } from 'next';
import Link from 'next/link';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { ComingSoonPage } from '@/components/honesty/coming-soon-page.tsx';
import { Button } from '@/components/ui/button.tsx';
import { activeRuleCount } from '@/data/compliance-store.ts';
import type { OwnCompliance } from '@/data/compliance.ts';
import { loadCompliance } from '@/data/compliance.ts';
import { loadWorkspaceRuleset } from '@/data/ruleset.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { COMPLIANCE_REVIEW } from '@/lib/features.ts';
import { ComplianceList } from './compliance-list.tsx';
import { COMPLIANCE_POINTS, COMPLIANCE_SUB, COMPLIANCE_SUMMARY, COMPLIANCE_TITLE } from './copy.ts';
import { UnreadableRules } from './unreadable-rules.tsx';

export const metadata: Metadata = { title: 'Compliance — BetPromoAI' };
export const dynamic = 'force-dynamic';

export default async function CompliancePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  // Switched off for the demo build: the page says what the review will do.
  if (!COMPLIANCE_REVIEW)
    return (
      <ComingSoonPage
        title={COMPLIANCE_TITLE}
        sub={COMPLIANCE_SUB}
        summary={COMPLIANCE_SUMMARY}
        points={COMPLIANCE_POINTS}
      />
    );
  const client = await dbPool().connect();
  let data:
    | {
        items: readonly OwnCompliance[];
        flags: number;
        jurisdictions: readonly string[];
        noActiveRule: boolean;
        unreadableRules: number;
      }
    | undefined;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace !== undefined) {
      // An own rule that cannot be read is left out of the checks, and said so below.
      const { ruleset, unreadable } = await loadWorkspaceRuleset(client);
      const { items, flags } = await loadCompliance(client, workspace, rulesetVersion(ruleset));
      data = {
        items,
        flags,
        jurisdictions: workspace.jurisdictions,
        noActiveRule: activeRuleCount(ruleset, workspace.jurisdictions) === 0,
        unreadableRules: unreadable.length,
      };
    }
  } finally {
    client.release();
  }
  return (
    <div className="grid gap-6">
      <header className="grid gap-1">
        <h1 className="text-xl font-bold tracking-tight">{COMPLIANCE_TITLE}</h1>
        <p className="text-small text-tertiary">{COMPLIANCE_SUB}</p>
      </header>
      {data === undefined ? (
        <NoWorkspace />
      ) : (
        <>
          {data.noActiveRule ? (
            // No rule runs at all (regulatory rules wait for review): the way to one that does.
            <div
              data-testid="no-active-rule"
              className="flex items-center justify-between gap-6 rounded-md bg-surface p-5 shadow-card"
            >
              <div className="grid gap-1">
                <p className="text-sm font-medium text-primary">No rule is checked yet.</p>
                <p className="text-small text-tertiary">
                  {data.jurisdictions.length > 0
                    ? 'The rules for your licences are still waiting for review.'
                    : 'No licence is set for your project, and you have no rules of your own.'}{' '}
                  Add your own rules and your promotions are checked against them at once.
                </p>
              </div>
              <Button asChild size="sm" variant="secondary">
                <Link href="/settings#own-rules">Add your own rules</Link>
              </Button>
            </div>
          ) : null}
          <UnreadableRules count={data.unreadableRules} />
          <ComplianceList
            items={data.items}
            jurisdictions={data.jurisdictions}
            flags={data.flags}
          />
        </>
      )}
    </div>
  );
}

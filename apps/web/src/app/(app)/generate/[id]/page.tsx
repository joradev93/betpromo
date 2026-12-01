import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { NoWorkspace } from '@/components/data/no-workspace.tsx';
import { shownCompliance } from '@/data/generated-compliance.ts';
import {
  loadChat,
  loadGeneratedPromotion,
  recheckStaleForScreens,
} from '@/data/generation-store.ts';
import { loadWorkspace } from '@/data/workspace.ts';
import { dbPool } from '@/lib/db.ts';
import { awaitDelay } from '@/lib/delay.ts';
import { PromotionWorkspace } from './promotion-workspace.tsx';

export const metadata: Metadata = { title: 'Generated promotion — BetPromoAI' };
export const dynamic = 'force-dynamic';

/**
 * One generated promotion (design brief screen 16, spec stage 13). Its compliance is the stored
 * result: a stale one is checked again (mechanical rules, no model call) under the re-check lock
 * before the page reads it (`recheckStaleForScreens`).
 */
export default async function GeneratedPromotionPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Promise<{ readonly delay?: string }>;
}) {
  await awaitDelay(searchParams);
  const { id } = await params;
  const client = await dbPool().connect();
  let data;
  try {
    const workspace = await loadWorkspace(client);
    if (workspace === undefined) return <NoWorkspace />;
    const ruleset = await recheckStaleForScreens(client, new Date());
    const view = await loadGeneratedPromotion(client, id, { ruleset });
    if (view === undefined) notFound();
    const report = shownCompliance(view.compliance);
    data = {
      view,
      jurisdictions: workspace.jurisdictions,
      initial: {
        promotion: view.promotion,
        reasons: view.reasons,
        report,
        messages: await loadChat(client, id),
      },
    };
  } finally {
    client.release();
  }
  return (
    <PromotionWorkspace
      id={data.view.id}
      batchId={data.view.batchId}
      origin={data.view.origin}
      jurisdictions={data.jurisdictions}
      initial={data.initial}
    />
  );
}

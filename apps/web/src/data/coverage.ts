/**
 * The comparison the dashboard counts gaps from: the same one /compare shows, built once by
 * `loadCompareView` so the two screens cannot disagree.
 */
import type { CompareResult } from '@betpromo/compare';
import type { ClientBase } from 'pg';
import { loadCompareView } from './compare-view.ts';
import type { Workspace } from './workspace.ts';

export async function loadComparison(
  client: ClientBase,
  workspace: Workspace,
  now: Date,
): Promise<CompareResult> {
  return (await loadCompareView(client, workspace, now)).result;
}

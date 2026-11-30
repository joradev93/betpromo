/**
 * The access rules (spec §5.6) for one request, with the session and the workspace read from the
 * database. Used by `proxy.ts` on every matched request (client-side navigations included) and
 * by the (app) layout as a second check. Relative imports only: the proxy bundle loads it.
 */
import type { ClientBase } from 'pg';
import { type Workspace, loadWorkspace } from '../data/workspace.ts';
import { routeFor } from './route-rule.ts';
import { readSession } from './session.ts';

/** Set by `proxy.ts` on every request it lets through: a layout cannot see the pathname. */
export const PATHNAME_HEADER = 'x-pathname';

export type Access = ReturnType<typeof routeFor>;

export async function accessFor(
  client: ClientBase,
  input: { readonly path: string; readonly token: string | undefined; readonly now: Date },
): Promise<{ readonly route: Access; readonly workspace: Workspace | undefined }> {
  const session =
    input.token === undefined ? undefined : await readSession(client, input.token, input.now);
  const workspace = await loadWorkspace(client);
  const route = routeFor({
    path: input.path,
    hasSession: session !== undefined,
    hasWorkspace: workspace !== undefined,
  });
  return { route, workspace };
}

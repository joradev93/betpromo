/**
 * The compliance ruleset the app checks against: the bundled UKGC and MGA rules, the category map,
 * and the operator's own rules (`own_rules`, jurisdiction "internal"). One place builds it, so the
 * screens, the worker and `pnpm compliance:recheck` always agree on the ruleset version a stored
 * result must carry to count. The version changes whenever an own rule is added, edited or
 * deleted, so results made before are stale. Relative imports only in this folder: scripts load it.
 *
 * Re-checks are serialised (`withLatestRuleset`): every writer of compliance results takes one
 * transaction-scoped advisory lock and loads the ruleset inside it, right before re-checking. A
 * re-check therefore never writes results under a ruleset older than one another re-check already
 * applied: the rule save on /settings, the manual scan's compliance step and the recheck script
 * all wait for each other, and each one reads the own rules as committed when its turn comes.
 */
import type { Ruleset } from '@betpromo/compliance';
import { bundledCategoryMap, bundledRegulatoryRules, loadRuleset } from '@betpromo/compliance';
import { inTransaction } from '@betpromo/identity';
import type { ClientBase } from 'pg';
import { loadOwnRules } from './own-rules.ts';

/** The bundled regulatory rules alone, without the operator's own rules. */
export function bundledRuleset(): Ruleset {
  return loadRuleset({ regulatory: bundledRegulatoryRules(), categories: bundledCategoryMap() });
}

export interface WorkspaceRuleset {
  readonly ruleset: Ruleset;
  /**
   * Ids of stored own rules that could not be read and are left out of the ruleset. Shown on
   * /settings (with a Delete action) and on /compliance, never dropped in silence.
   */
  readonly unreadable: readonly string[];
}

/** The workspace ruleset, with the own rules that could not be read named beside it. */
export async function loadWorkspaceRuleset(client: ClientBase): Promise<WorkspaceRuleset> {
  const own = await loadOwnRules(client);
  return {
    ruleset: loadRuleset({
      regulatory: bundledRegulatoryRules(),
      internal: own.rules,
      categories: bundledCategoryMap(),
    }),
    unreadable: own.unreadable,
  };
}

/**
 * The workspace ruleset: the bundled regulatory rules and the operator's own rules. An own rule
 * that cannot be read is left out (`loadWorkspaceRuleset` names it).
 */
export async function currentRuleset(client: ClientBase): Promise<Ruleset> {
  return (await loadWorkspaceRuleset(client)).ruleset;
}

export type RulesetLoader = (client: ClientBase) => Promise<Ruleset>;

/**
 * The two-key advisory lock every compliance re-check holds. The two-key form has its own key
 * space, apart from the one-key `hashtext('scan:' || id)` competitor locks (apps/worker/src/lock.ts).
 */
export const RECHECK_LOCK = [0x62705243, 1] as const; // "bpRC", 1

/**
 * Runs `work` with the latest ruleset, in a transaction that holds the re-check lock: the ruleset
 * is loaded after the lock is taken, so it includes every own rule committed before, and no other
 * re-check runs until this one commits. Every code path that stores compliance results under a
 * loaded ruleset goes through here, and does all its ruleset-dependent re-checks (own promotions,
 * generated promotions) inside `work`. `load` is the production loader unless a test passes one.
 * This is the one owner of the transaction: `work` must not send BEGIN or COMMIT (a COMMIT would
 * end this transaction and free the lock early); it may use savepoints.
 */
export async function withLatestRuleset<T>(
  client: ClientBase,
  work: (ruleset: Ruleset) => Promise<T>,
  load: RulesetLoader = currentRuleset,
): Promise<T> {
  return inTransaction(client, async () => {
    await client.query('SELECT pg_advisory_xact_lock($1, $2)', [...RECHECK_LOCK]);
    return work(await load(client));
  });
}

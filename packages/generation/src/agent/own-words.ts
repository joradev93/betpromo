/**
 * Eligible games are the one text value a chat change may write (owner decision 2026-12-02,
 * after the third user test; a narrow exception to decision 32). Each game name must be words the
 * operator wrote in this chat, so the model can neither invent a game nor carry text over from a
 * competitor page into the operator's promotion.
 */
import type { Patch } from '../patch.ts';

const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** A level name the system may write itself: "Deposit 2", "Level 3". */
const PLAIN_LEVEL = /^(deposit|level) \d{1,2}$/i;

/**
 * The game names and level names a patch sets that the operator's messages never contain, each
 * once. A level name may also be the plain "Deposit N" or "Level N" (owner decision 2026-12-03).
 */
export function notOperatorWords(patch: Patch, operatorMessages: readonly string[]): string[] {
  const said = operatorMessages.map(normalise);
  const missing: string[] = [];
  const conditions = patch.ops.flatMap((op) =>
    op.op === 'set_levels'
      ? op.levels.map((l) => l.condition)
      : op.op === 'add_level'
        ? [op.condition]
        : [],
  );
  for (const name of conditions) {
    const plain = PLAIN_LEVEL.test(name.trim());
    if (!plain && !said.some((m) => m.includes(normalise(name))) && !missing.includes(name)) {
      missing.push(name);
    }
  }
  for (const op of patch.ops) {
    if (op.op !== 'set' || op.field !== 'eligible_games' || !Array.isArray(op.value)) continue;
    for (const game of op.value as unknown[]) {
      if (typeof game !== 'string') continue;
      if (!said.some((m) => m.includes(normalise(game))) && !missing.includes(game)) {
        missing.push(game);
      }
    }
  }
  return missing;
}

/**
 * Eligible games are the one text value a chat change may write (owner decision 2026-12-02,
 * after the third user test; a narrow exception to decision 32). Each game name must be words the
 * operator wrote in this chat, so the model can neither invent a game nor carry text over from a
 * competitor page into the operator's promotion.
 */
import type { Patch } from '../patch.ts';

const normalise = (text: string): string => text.replace(/\s+/g, ' ').trim().toLowerCase();

/** The game names a patch sets that the operator's messages never contain, each once. */
export function notOperatorWords(patch: Patch, operatorMessages: readonly string[]): string[] {
  const said = operatorMessages.map(normalise);
  const missing: string[] = [];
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

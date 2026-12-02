/**
 * One AI chat turn on one generated promotion (S10g spec §1, §5–§7): what the chat route runs
 * inside its event stream. It reads the turn's setup, stores the operator's message, runs the
 * agent loop with the spend guard and the store wired in, stores the reply and ends with `done`.
 *
 * No transaction spans the turn: each saved change is its own short transaction
 * (`commitChatPatch`), so a slow model never holds a lock. Without a model, or once a spending
 * limit is reached, the rule-based chat answers instead and a notice says why.
 */
import 'server-only';
import { CHAT_MODEL } from '@betpromo/domain';
import type {
  AgentHooks,
  AgentTurnResult,
  ChatModel,
  ChatStreamEvent,
  NoticeKind,
} from '@betpromo/generation';
import { buildSystem, streamChatTurn, visibleRuleIds } from '@betpromo/generation';
import type { ClientBase } from 'pg';
import { shownCompliance } from '../../data/generated-compliance.ts';
import {
  commitChatPatch,
  loadChatSetup,
  loadPromotionLibrary,
  sendChatMessage,
  storeAssistantMessage,
  storeMessageNotices,
  storeUserMessage,
} from '../../data/generation-store.ts';
import { currentRuleset, withLatestRuleset } from '../../data/ruleset.ts';
import { CHAT_MAX_TOKENS } from './anthropic-chat-model.ts';
import {
  chatLimits,
  chatSpend,
  reserveCall,
  settleCall,
  spendLevel,
  worstCaseUsd,
} from './chat-budget.ts';

export interface ChatTurnDeps {
  /** A database session for the turn (a pool client in the app); released when the turn ends. */
  readonly connect: () => Promise<ClientBase & { release(): void }>;
  readonly now: () => Date;
  /** Where the spending limits are read from (`process.env` in the app). */
  readonly env: Record<string, string | undefined>;
  /** A new model for each turn (`chatModelFromEnv` in the app); undefined when there is none. */
  readonly model: () => ChatModel | undefined;
}

const dayOf = (now: Date): string => now.toISOString().slice(0, 10);

/** The reply stored when a turn broke after the operator's message was stored. */
const FAILED: AgentTurnResult = {
  text: '',
  thinking: '',
  steps: [],
  drafts: [],
  notices: [],
  status: 'failed',
};

const errorText = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * The rule-based chat answers (spec §7): the same turn as before S10g, under the re-check lock,
 * with the notice stored on its reply; then the notice, the whole reply, the stored change when
 * one applied, and `done`.
 */
async function simpleTurn(
  client: ClientBase,
  promotionId: string,
  message: string,
  now: Date,
  why: { readonly kind: NoticeKind; readonly detail?: string },
  emit: (event: ChatStreamEvent) => void,
): Promise<void> {
  const turn = await withLatestRuleset(client, async (ruleset) => {
    const done = await sendChatMessage(client, promotionId, message, {
      ruleset,
      today: dayOf(now),
      now,
    });
    const reply = done.messages.at(-1);
    if (reply?.role === 'assistant') await storeMessageNotices(client, reply.id, [why]);
    return done;
  });
  emit({ type: 'notice', ...why });
  emit({ type: 'text', delta: turn.reply });
  if (turn.patch !== undefined) {
    emit({
      type: 'change',
      patch: turn.patch,
      promotion: turn.promotion.promotion,
      reasons: turn.promotion.reasons,
      report: shownCompliance(turn.promotion.compliance),
    });
  }
  emit({ type: 'done' });
}

/**
 * Runs one chat turn and streams its events through `emit`. `message` has been checked by the
 * caller (not empty, not too long). `signal` stops the turn: changes already saved stay, and the
 * partial reply is stored as `stopped`. Every spend reservation is settled before this returns.
 */
export async function runChatTurn(
  deps: ChatTurnDeps,
  promotionId: string,
  message: string,
  emit: (event: ChatStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  // An event the browser can no longer take is dropped: the turn still finishes and is stored.
  const send = (event: ChatStreamEvent): void => {
    try {
      emit(event);
    } catch {
      // The stream is gone; the stored message is what the operator sees on reload.
    }
  };
  // Created per turn: the e2e model plays a fixed script from its start.
  const model = deps.model();
  const client = await deps.connect();
  try {
    const limits = chatLimits(deps.env);
    if (model === undefined) {
      await simpleTurn(client, promotionId, message, deps.now(), { kind: 'simple_mode' }, send);
      return;
    }
    const spend = spendLevel(await chatSpend(client, deps.now()), limits);
    if (spend.level === 'over') {
      const why = { kind: 'limit_reached', detail: spend.period } as const;
      await simpleTurn(client, promotionId, message, deps.now(), why, send);
      return;
    }
    // Said first and stored first with the reply: which limit is near.
    const near =
      spend.level === 'near' ? ({ kind: 'limit_near', detail: spend.period } as const) : undefined;

    const ruleset = await currentRuleset(client);
    const start = deps.now();
    // Read before this message is stored, so the history does not carry it a second time.
    const setup = await loadChatSetup(client, promotionId, { ruleset, now: start });
    if (setup === undefined) throw new Error(`generated promotion ${promotionId} not found`);
    await storeUserMessage(client, promotionId, message, start);
    if (near !== undefined) send({ type: 'notice', ...near });

    // The operator's message is stored: from here on, every way out stores a reply too.
    let reserved: string | undefined;
    try {
      const hooks: AgentHooks = {
        emit: send,
        beforeCall: async (call) => {
          // Re-read each time: another tab's calls count too.
          const level = spendLevel(await chatSpend(client, deps.now()), limits);
          if (level.level === 'over') return 'limit';
          reserved = await reserveCall(client, {
            promotionId,
            model: CHAT_MODEL,
            worstUsd: worstCaseUsd(call, CHAT_MODEL, CHAT_MAX_TOKENS),
            now: deps.now(),
          });
          return 'go';
        },
        afterCall: async (result) => {
          const id = reserved;
          reserved = undefined;
          if (id === undefined) return;
          try {
            // The usage object goes on unchanged: a fallback's `iterations` is priced per attempt.
            await settleCall(client, id, result);
          } catch (error) {
            console.error('chat call could not be settled', id, errorText(error));
          }
        },
        commit: (patch, expectedVersion) =>
          commitChatPatch(client, promotionId, patch, expectedVersion, deps.now()),
      };
      const result = await streamChatTurn(
        {
          message,
          facts: setup.facts,
          version: setup.version,
          system: buildSystem(setup.workspace),
          history: setup.history,
          compliance: {
            ruleset,
            jurisdictions: setup.workspace.licences,
            observedOn: dayOf(start),
          },
          knownRuleIds: visibleRuleIds(setup.workspace, setup.facts.draft?.report),
          library: {
            load: () => loadPromotionLibrary(client, promotionId, setup.workspace.verticals),
          },
          signal,
        },
        model,
        hooks,
      );
      await storeAssistantMessage(
        client,
        promotionId,
        near === undefined ? result : { ...result, notices: [near, ...result.notices] },
        deps.now(),
      );
    } catch (error) {
      console.error('chat turn failed', errorText(error));
      send({ type: 'error', code: 'failed' });
      // A reservation the loop could not settle counts its worst case; none stays reserved.
      if (reserved !== undefined) {
        await settleCall(client, reserved, { failed: true, error: errorText(error) }).catch(
          (settleError: unknown) => {
            console.error('chat call could not be settled', reserved, errorText(settleError));
          },
        );
      }
      try {
        await storeAssistantMessage(client, promotionId, FAILED, deps.now());
      } catch (storeError) {
        console.error('chat turn: the failed reply could not be stored', errorText(storeError));
      }
    }
    send({ type: 'done' });
  } finally {
    client.release();
  }
}

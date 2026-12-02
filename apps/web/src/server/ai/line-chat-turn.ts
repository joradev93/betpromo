/**
 * One AI chat turn on one comparison line (S10h spec §2 goals 5–7, §7.2): what the line chat route
 * runs inside its event stream. The same shape as `runChatTurn` (S10g): read the setup, store the
 * operator's message, run the agent loop with the spend guard and the store wired in, store the
 * reply, end with `done`. The loop may change the line's draft (`commitChatPatch`) or, after a
 * discussed change, create it (`createChatDraft`), each in its own short transaction.
 *
 * Without a model, or once a spending limit is reached, the simple chat answers instead and says
 * why: on a line with a draft the rule-based chat works on the draft; without one it says the
 * assistant is not available.
 */
import 'server-only';
import { CHAT_MODEL } from '@betpromo/domain';
import type {
  AgentHooks,
  AgentTurnResult,
  ChatStreamEvent,
  CommitResult,
  NoticeKind,
} from '@betpromo/generation';
import { buildSystem, chatTurn, streamChatTurn, visibleRuleIds } from '@betpromo/generation';
import type { ClientBase } from 'pg';
import { shownCompliance } from '../../data/generated-compliance.ts';
import {
  commitChatPatch,
  loadGeneratedPromotion,
  loadPromotionLibrary,
} from '../../data/generation-store.ts';
import {
  storeLineAssistantMessage,
  storeLineMessageNotices,
  storeLineUserMessage,
  loadLineChat,
} from '../../data/line-chat-store.ts';
import { loadLineChatSetup } from '../../data/line-chat-setup.ts';
import { createChatDraft } from '../../data/line-drafts.ts';
import type { LineKey } from '../../data/line-view.ts';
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
import type { ChatTurnDeps } from './chat-turn.ts';

/** Said by the simple chat on a line with no draft. */
export const NO_ASSISTANT_REPLY =
  'The AI assistant is not available right now. You can still read every promotion on this line.';

const dayOf = (now: Date): string => now.toISOString().slice(0, 10);
const keyText = (key: LineKey): string => `${key.vertical}:${key.row}:${key.form}`;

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

/** The simple chat: the rule-based chat on the draft, or a fixed reply without one. */
async function simpleTurn(
  client: ClientBase,
  key: LineKey,
  message: string,
  now: Date,
  why: { readonly kind: NoticeKind; readonly detail?: string },
  emit: (event: ChatStreamEvent) => void,
): Promise<void> {
  const ruleset = await currentRuleset(client);
  const setup = await loadLineChatSetup(client, key, { ruleset, now });
  await storeLineUserMessage(client, key, message, now);
  let reply = NO_ASSISTANT_REPLY;
  let saved: { patch: NonNullable<AgentTurnResult['patch']>; result: CommitResult } | undefined;
  const draft = setup?.facts.draft;
  if (setup?.draft !== undefined && draft !== undefined) {
    const turn = await chatTurn({
      message,
      promotion: draft.promotion,
      reasons: draft.reasons,
      compliance: {
        ruleset,
        jurisdictions: setup.workspace.licences,
        observedOn: dayOf(now),
      },
    });
    reply = turn.reply;
    if (turn.patch !== undefined) {
      const result = await commitChatPatch(
        client,
        setup.draft.id,
        turn.patch,
        setup.draft.version,
        now,
      );
      if (result.ok) saved = { patch: turn.patch, result };
      else reply = result.message;
    }
  }
  await storeLineAssistantMessage(
    client,
    key,
    {
      text: reply,
      thinking: '',
      steps: [],
      drafts: [],
      notices: [],
      status: 'complete',
      ...(saved === undefined ? {} : { patch: saved.patch }),
      ...(setup?.draft === undefined ? {} : { draftId: setup.draft.id }),
    },
    now,
  );
  const stored = (await loadLineChat(client, key)).at(-1);
  if (stored !== undefined) await storeLineMessageNotices(client, stored.id, [why]);
  emit({ type: 'notice', ...why });
  emit({ type: 'text', delta: reply });
  if (saved?.result.ok === true) {
    emit({
      type: 'change',
      patch: saved.patch,
      promotion: saved.result.promotion,
      reasons: saved.result.reasons,
      report: saved.result.report,
    });
  }
  emit({ type: 'done' });
}

/**
 * Runs one line chat turn and streams its events through `emit`. `message` has been checked by the
 * caller. `signal` stops the turn: changes already saved stay, and the partial reply is stored.
 * Every spend reservation is settled before this returns.
 */
export async function runLineChatTurn(
  deps: ChatTurnDeps,
  key: LineKey,
  message: string,
  emit: (event: ChatStreamEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const send = (event: ChatStreamEvent): void => {
    try {
      emit(event);
    } catch {
      // The stream is gone; the stored message is what the operator sees on reload.
    }
  };
  const model = deps.model();
  const client = await deps.connect();
  try {
    const limits = chatLimits(deps.env);
    if (model === undefined) {
      await simpleTurn(client, key, message, deps.now(), { kind: 'simple_mode' }, send);
      return;
    }
    const spend = spendLevel(await chatSpend(client, deps.now()), limits);
    if (spend.level === 'over') {
      const why = { kind: 'limit_reached', detail: spend.period } as const;
      await simpleTurn(client, key, message, deps.now(), why, send);
      return;
    }
    const near =
      spend.level === 'near' ? ({ kind: 'limit_near', detail: spend.period } as const) : undefined;

    const ruleset = await currentRuleset(client);
    const start = deps.now();
    const setup = await loadLineChatSetup(client, key, { ruleset, now: start });
    if (setup === undefined) throw new Error(`line ${keyText(key)} not found`);
    await storeLineUserMessage(client, key, message, start);
    if (near !== undefined) send({ type: 'notice', ...near });

    // The draft the turn changed or created; the reply names it.
    let draftId = setup.draft?.id;
    let reserved: string | undefined;
    try {
      const hooks: AgentHooks = {
        emit: send,
        beforeCall: async (call) => {
          const level = spendLevel(await chatSpend(client, deps.now()), limits);
          if (level.level === 'over') return 'limit';
          reserved = await reserveCall(client, {
            lineKey: keyText(key),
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
            await settleCall(client, id, result);
          } catch (error) {
            console.error('chat call could not be settled', id, errorText(error));
          }
        },
        commit: (patch, expectedVersion) => {
          if (draftId === undefined) throw new Error('no draft to change');
          return commitChatPatch(client, draftId, patch, expectedVersion, deps.now());
        },
        create: async (input) => {
          const now = deps.now();
          const made = await withLatestRuleset(client, (latest) =>
            createChatDraft(client, key, input, { ruleset: latest, today: dayOf(now), now }),
          );
          if (!made.ok) return { ok: false, reason: 'invalid', message: made.message };
          draftId = made.view.id;
          const stored = await loadGeneratedPromotion(client, made.view.id, { ruleset });
          return {
            ok: true,
            version: 0,
            promotion: made.view.promotion,
            reasons: made.view.reasons,
            report: shownCompliance(stored?.compliance ?? made.view.compliance),
          };
        },
      };
      const result = await streamChatTurn(
        {
          message,
          facts: setup.facts,
          ...(setup.draft === undefined ? {} : { version: setup.draft.version }),
          system: buildSystem(setup.workspace),
          history: setup.history,
          compliance: {
            ruleset,
            jurisdictions: setup.workspace.licences,
            observedOn: dayOf(start),
          },
          knownRuleIds: visibleRuleIds(setup.workspace, setup.facts.draft?.report),
          library: {
            load: () => loadPromotionLibrary(client, draftId ?? '', setup.workspace.verticals),
          },
          signal,
        },
        model,
        hooks,
      );
      await storeLineAssistantMessage(
        client,
        key,
        {
          ...(near === undefined ? result : { ...result, notices: [near, ...result.notices] }),
          ...(draftId === undefined ? {} : { draftId }),
        },
        deps.now(),
      );
    } catch (error) {
      console.error('line chat turn failed', errorText(error));
      send({ type: 'error', code: 'failed' });
      if (reserved !== undefined) {
        await settleCall(client, reserved, { failed: true, error: errorText(error) }).catch(
          (settleError: unknown) => {
            console.error('chat call could not be settled', reserved, errorText(settleError));
          },
        );
      }
      try {
        await storeLineAssistantMessage(client, key, FAILED, deps.now());
      } catch (storeError) {
        console.error(
          'line chat turn: the failed reply could not be stored',
          errorText(storeError),
        );
      }
    }
    send({ type: 'done' });
  } finally {
    client.release();
  }
}

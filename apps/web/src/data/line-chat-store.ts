/**
 * The line chat's storage (S10h spec §2 goal 5, §7.2): one conversation per comparison line in
 * `line_chat_messages` (migration 0015), read and written like the chat of one generated promotion
 * (`generation-store.ts`), keyed by the line instead. A reply, its reasoning and its drafts are chat
 * content only, never promotion content (decision 32). Server-only. Relative imports only in this
 * folder.
 */
import type { AgentTurnResult, NoticeKind, Patch } from '@betpromo/generation';
import type { ClientBase } from 'pg';
import type { ChatMessage, ChatMessageStatus } from './generation-store.ts';
import type { LineKey } from './line-view.ts';

const LINE = `vertical = $1 AND row = $2 AND form = $3`;
const lineParams = (key: LineKey): string[] => [key.vertical, key.row, key.form];

/** Whether the line has any chat message. */
export async function hasLineChat(client: ClientBase, key: LineKey): Promise<boolean> {
  const { rows } = await client.query<{ any: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM line_chat_messages WHERE ${LINE}) AS any`,
    lineParams(key),
  );
  return rows[0]?.any ?? false;
}

/** The chat of one line, oldest first. */
export async function loadLineChat(client: ClientBase, key: LineKey): Promise<ChatMessage[]> {
  const { rows } = await client.query<{
    id: string;
    role: 'user' | 'assistant';
    text: string;
    patch: Patch | null;
    steps: NonNullable<ChatMessage['steps']> | null;
    thinking: string | null;
    drafts: NonNullable<ChatMessage['drafts']> | null;
    notices: NonNullable<ChatMessage['notices']> | null;
    status: ChatMessageStatus;
    created_at: Date;
  }>(
    `SELECT id::text AS id, role, text, patch, steps, thinking, drafts, notices, status, created_at
       FROM line_chat_messages m
      -- By the numeric column: the output alias "id" is text, where '10' sorts before '9'.
      WHERE ${LINE} ORDER BY m.id`,
    lineParams(key),
  );
  return rows.map((row) => ({
    id: row.id,
    role: row.role,
    text: row.text,
    ...(row.patch === null ? {} : { patch: row.patch }),
    ...(row.steps === null ? {} : { steps: row.steps }),
    ...(row.thinking === null ? {} : { thinking: row.thinking }),
    ...(row.drafts === null ? {} : { drafts: row.drafts }),
    ...(row.notices === null ? {} : { notices: row.notices }),
    status: row.status,
    createdAt: row.created_at.toISOString(),
  }));
}

/** Stores the operator's message at the start of a turn. */
export async function storeLineUserMessage(
  client: ClientBase,
  key: LineKey,
  text: string,
  at: Date,
): Promise<void> {
  await client.query(
    `INSERT INTO line_chat_messages (vertical, row, form, role, text, created_at)
     VALUES ($1, $2, $3, 'user', $4, $5)`,
    [...lineParams(key), text.trim(), at],
  );
}

/** Absent when empty, so loadLineChat leaves the field out. */
const jsonOrNull = (list: readonly unknown[]): string | null =>
  list.length === 0 ? null : JSON.stringify(list);

/**
 * Stores the assistant's message at the end of a turn: its text, the ops it saved, steps,
 * reasoning summary, drafts, notices, how it ended, the model, and the draft it changed or created.
 */
export async function storeLineAssistantMessage(
  client: ClientBase,
  key: LineKey,
  result: AgentTurnResult & { readonly draftId?: string },
  at: Date,
): Promise<void> {
  await client.query(
    `INSERT INTO line_chat_messages
       (vertical, row, form, draft_id, role, text, patch, steps, thinking, drafts, notices, status,
        model, created_at)
     VALUES ($1, $2, $3, $4, 'assistant', $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
    [
      ...lineParams(key),
      result.draftId ?? null,
      result.text,
      result.patch === undefined ? null : JSON.stringify(result.patch),
      jsonOrNull(result.steps),
      result.thinking === '' ? null : result.thinking,
      jsonOrNull(result.drafts),
      jsonOrNull(result.notices),
      result.status,
      result.model ?? null,
      at,
    ],
  );
}

/** Puts notices on one stored message (the simple chat says why it answered). */
export async function storeLineMessageNotices(
  client: ClientBase,
  messageId: string,
  notices: readonly { kind: NoticeKind; detail?: string }[],
): Promise<void> {
  await client.query(`UPDATE line_chat_messages SET notices = $2 WHERE id = $1`, [
    messageId,
    JSON.stringify(notices),
  ]);
}

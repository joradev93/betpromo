/**
 * The operator's own compliance rules (`own_rules`, migration 0010): one rule record per row,
 * validated with `ruleSchema` on every read and write. Ids are `OWN-NNN` from a sequence that is
 * never reset, so an id is never reused after a delete. Storage only: saving with a re-check of
 * the own promotions is in settings.ts. Relative imports only in this folder: scripts load it.
 */
import type { Rule } from '@betpromo/compliance';
import { INTERNAL, ruleSchema } from '@betpromo/compliance';
import type { ClientBase } from 'pg';
import { z } from 'zod';
import type { OwnRuleView } from '../own-rules/kinds.ts';
import { fromRuleRecord, ownRuleId } from '../own-rules/record.ts';

function parseStored(id: string, raw: unknown): Rule {
  const parsed = ruleSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`own rule ${id}: ${z.prettifyError(parsed.error)}`);
  if (parsed.data.id !== id) throw new Error(`own rule ${id}: the record has id ${parsed.data.id}`);
  if (parsed.data.jurisdiction !== INTERNAL) {
    throw new Error(`own rule ${id}: jurisdiction must be "${INTERNAL}"`);
  }
  return parsed.data;
}

const checked = (rule: Rule): Rule => parseStored(rule.id, rule);

export interface OwnRules {
  /** Every own rule that could be read, by id. */
  readonly rules: Rule[];
  /** Ids of stored rows the rule schema refuses: left out of every check, never dropped silently. */
  readonly unreadable: string[];
}

/**
 * Every own rule, by id. One stored row the schema refuses does not break the others: it is
 * logged and named in `unreadable`, so the screens can say so and offer to delete it.
 */
export async function loadOwnRules(client: ClientBase): Promise<OwnRules> {
  const { rows } = await client.query<{ id: string; record: unknown }>(
    'SELECT id, record FROM own_rules ORDER BY id',
  );
  const rules: Rule[] = [];
  const unreadable: string[] = [];
  for (const row of rows) {
    try {
      rules.push(parseStored(row.id, row.record));
    } catch (error) {
      console.error('own rules: a stored rule cannot be read; it is left out', error);
      unreadable.push(row.id);
    }
  }
  return { rules, unreadable };
}

export async function loadOwnRule(client: ClientBase, id: string): Promise<Rule | undefined> {
  const { rows } = await client.query<{ record: unknown }>(
    'SELECT record FROM own_rules WHERE id = $1',
    [id],
  );
  const row = rows[0];
  return row === undefined ? undefined : parseStored(id, row.record);
}

/** The next rule id. Taken from the sequence: never given out twice, also after a delete. */
export async function nextOwnRuleId(client: ClientBase): Promise<string> {
  const { rows } = await client.query<{ n: string }>(`SELECT nextval('own_rule_number') AS n`);
  return ownRuleId(Number(rows[0]?.n));
}

export async function insertOwnRule(client: ClientBase, rule: Rule, now: Date): Promise<void> {
  await client.query(
    'INSERT INTO own_rules (id, record, created_at, updated_at) VALUES ($1, $2, $3, $3)',
    [rule.id, JSON.stringify(checked(rule)), now],
  );
}

/** Replaces a rule's record. False when no rule has that id. */
export async function updateOwnRule(client: ClientBase, rule: Rule, now: Date): Promise<boolean> {
  const { rowCount } = await client.query(
    'UPDATE own_rules SET record = $2, updated_at = $3 WHERE id = $1',
    [rule.id, JSON.stringify(checked(rule)), now],
  );
  return rowCount === 1;
}

/** False when no rule has that id. */
export async function deleteOwnRule(client: ClientBase, id: string): Promise<boolean> {
  const { rowCount } = await client.query('DELETE FROM own_rules WHERE id = $1', [id]);
  return rowCount === 1;
}

/**
 * Every own rule with its form, for the settings table, and the ids of the rules the table can
 * only offer to delete: rows that cannot be read, and records no form kind can show.
 */
export async function loadOwnRuleViews(
  client: ClientBase,
): Promise<{ readonly rules: OwnRuleView[]; readonly unreadable: string[] }> {
  const own = await loadOwnRules(client);
  const rules: OwnRuleView[] = [];
  const unreadable = [...own.unreadable];
  for (const rule of own.rules) {
    const form = fromRuleRecord(rule);
    if (form === undefined) unreadable.push(rule.id);
    else rules.push({ id: rule.id, kind: form.kind, form });
  }
  return { rules, unreadable: unreadable.sort() };
}

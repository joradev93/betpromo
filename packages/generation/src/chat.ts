/**
 * Chat scoped to one generated promotion (decisions 31, 32). An interpreter reads one message and
 * returns a reply and, for an edit, a typed `Patch`. `chatTurn` is the handler: the patch, and only
 * the patch, goes through `applyPatch`; the reply is returned to be stored as a chat message and is
 * never written into the promotion. Compliance re-runs on every edit and the report comes back with
 * the reply.
 *
 * The shipped interpreter is deterministic (owner decision: no paid model calls). A model-backed one
 * can be added later behind the same `ChatInterpreter` interface.
 */
import { FIELD_LABEL, fieldLabel, valueText } from '@betpromo/alert/format';
import type { ComplianceReport, Coverage, RuleResult } from '@betpromo/compliance';
import { INTERNAL, checkMechanical, checkPromotion } from '@betpromo/compliance';
import type { FieldKind, ParsedPromotion } from '@betpromo/domain';
import { FIELD_KIND, ROWS, fieldSchema, rowOf } from '@betpromo/domain';
import { differenceFromBest } from './generate.ts';
import type { NewLevel, Patch, PatchOp } from './patch.ts';
import { applyPatch, patchSchema } from './patch.ts';
import { containsWord, scrub } from './render.ts';
import { removedWords, ruleName } from './repair.ts';
import type { DirectedField } from './stance.ts';
import { bestValue } from './stance.ts';
import type { At, ComplianceContext, Reason } from './types.ts';

export type { ComplianceContext } from './types.ts';

export type Intent = 'edit' | 'why' | 'alternatives' | 'draft' | 'help';

export interface ChatContext {
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
}

export interface Interpretation {
  readonly intent: Intent;
  readonly reply: string;
  readonly patch?: Patch;
}

export interface ChatInterpreter {
  interpret(message: string, context: ChatContext): Promise<Interpretation>;
}

// ---------------------------------------------------------------------------------------------
// The deterministic interpreter

interface Synonym {
  readonly field: string;
  readonly at: 'promotion' | 'component';
  readonly pattern: RegExp;
}

/**
 * Words that name a field. When several match one clause, the longest match wins ("max cashback"
 * over "cashback", "spin value" over "spins"). "up to" is not a field name: it qualifies the number
 * after it, and a number it qualifies is resolved by `capFor`.
 */
export const SYNONYMS: readonly Synonym[] = [
  { field: 'spins_count', at: 'component', pattern: /\b(?:free\s+)?spins?\b/ },
  {
    field: 'spin_value',
    at: 'component',
    pattern: /\b(?:spin\s+value|value\s+per\s+spin|per\s+spin|each)\b/,
  },
  {
    field: 'wagering_requirement',
    at: 'component',
    pattern: /\b(?:wagering(?:\s+requirements?)?|wager|playthrough|rollover)\b/,
  },
  { field: 'max_bonus', at: 'component', pattern: /\b(?:max(?:imum)?\s+bonus|bonus\s+cap)\b/ },
  { field: 'match_percent', at: 'component', pattern: /\b(?:deposit\s+)?match\b/ },
  { field: 'cashback_percent', at: 'component', pattern: /\bcash\s?back\b/ },
  {
    field: 'max_amount',
    at: 'component',
    pattern: /\b(?:max(?:imum)?\s+cash\s?back|cash\s?back\s+cap|max(?:imum)?\s+amount)\b/,
  },
  { field: 'max_win', at: 'component', pattern: /\b(?:max(?:imum)?\s+win|win\s+cap)\b/ },
  { field: 'min_deposit', at: 'promotion', pattern: /\b(?:min(?:imum)?\s+deposit|min\s+dep)\b/ },
  {
    field: 'expiry_days',
    at: 'component',
    pattern: /\b(?:expiry|expires?|valid\s+for|days\s+to\s+use)\b/,
  },
  { field: 'reward_amount', at: 'component', pattern: /\breward(?:\s+amount)?\b/ },
  { field: 'prize_pool', at: 'component', pattern: /\bprize\s+pool\b/ },
  { field: 'min_stake', at: 'component', pattern: /\bmin(?:imum)?\s+stake\b/ },
  { field: 'max_stake', at: 'component', pattern: /\bmax(?:imum)?\s+stake\b/ },
  { field: 'min_odds', at: 'component', pattern: /\bmin(?:imum)?\s+odds\b/ },
];

/** "why" always asks for a reason; "reason" does only when no edit verb is said with it. */
const WHY = /\bwhy\b|\bhow did you (?:choose|pick|get|decide)\b|\bwhere did\b/;
const REASON = /\breasons?\b/;
const EDIT_VERB =
  /\b(?:make|set|change|put|raise|lower|increase|decrease|reduce|cut|bump|switch|remove|drop|delete|add|give)\b/;
/** A message that asks something is never an edit. */
const QUESTION_START =
  /^(?:why|what|which|how|where|when|who|whose|is|are|was|were|does|did|isn't|aren't|doesn't|didn't|do\s+(?:you|we|i|they))\b/;
const ALTERNATIVES =
  /\balternatives?\b|\boptions?\b|\bother stance\b|\baggressive\b|\bconservative\b/;
const DRAFT = /\bdraft\b|\bcopy\b|\bheadline\b|\bterms\b|\bt\s?&\s?cs?\b/;
/** A remove word right before the field it removes ("remove max win", "no expiry"). */
const REMOVE_BEFORE = /\b(?:remove|drop|delete|without|no)\s+(?:the\s+)?$/;
const WAGER_FREE = /\bwager[\s-]?free\b|\bno\s+wagering\b|\bwithout\s+wagering\b/;
const UP_TO_BEFORE = /\bup\s+to\s*$/;
const PART = /\b(?:part|component)\s+(\d+)\b/;

/** What a currency symbol or code can mean. "$" is several currencies, so it is never assumed. */
const SYMBOL_CURRENCIES: Readonly<Record<string, readonly string[]>> = {
  '£': ['GBP'],
  '€': ['EUR'],
  $: ['USD', 'CAD', 'AUD', 'NZD'],
};
const CODES = ['gbp', 'eur', 'usd', 'cad', 'aud', 'nzd', 'sek', 'nok', 'dkk', 'chf', 'pln', 'zar'];
const CODE = `(?:${CODES.join('|')})`;
/**
 * A number, with what is typed around it: a currency symbol or code before it, "x" or "%" after
 * it, a currency code after it. A leading-dot decimal (".20") is a decimal.
 */
const NUMBER = new RegExp(
  `(?:([£$€])\\s*|\\b(${CODE})\\s*)?(?<![\\w.])(\\d+(?:\\.\\d+)?|\\.\\d+)(?:\\s*(x\\b|%))?(?:\\s*\\b(${CODE})\\b)?`,
  'g',
);

const normalise = (message: string): string =>
  message
    .toLowerCase()
    .replace(/,(?=\d{3}\b)/g, '')
    .replace(/\s+/g, ' ')
    .trim();

const isQuestion = (text: string): boolean => text.endsWith('?') || QUESTION_START.test(text);

interface Span {
  readonly start: number;
  readonly end: number;
}

interface Named extends Span {
  readonly s: Synonym;
}

/** The fields a clause names, in order: longest matches first, never overlapping. */
function fieldsIn(clause: string): Named[] {
  const all = SYNONYMS.flatMap((s) =>
    [...clause.matchAll(new RegExp(s.pattern.source, 'g'))].map((m) => ({
      s,
      start: m.index,
      end: m.index + m[0].length,
    })),
  ).sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);
  const kept: Named[] = [];
  for (const m of all) {
    if (kept.some((k) => m.start < k.end && k.start < m.end)) continue;
    if (kept.some((k) => k.s.field === m.s.field)) continue;
    kept.push(m);
  }
  return kept.sort((a, b) => a.start - b.start);
}

/** The field a message names (the longest synonym match), or undefined. */
function fieldIn(text: string): Synonym | undefined {
  return fieldsIn(text)[0]?.s ?? (/\d\s*x\b/.test(text) ? WAGERING : undefined);
}

const WAGERING = SYNONYMS.find((s) => s.field === 'wagering_requirement') as Synonym;
const synonymOf = (field: string): Synonym => SYNONYMS.find((s) => s.field === field) as Synonym;

interface Num extends Span {
  readonly value: number;
  /** As typed, for the reply. */
  readonly text: string;
  readonly suffix?: 'x' | '%';
  /** The currencies a symbol or code next to it can mean. */
  readonly currencies?: readonly string[];
}

function numbersIn(clause: string): Num[] {
  return [...clause.matchAll(NUMBER)].map((m) => {
    const code = m[2] ?? m[5];
    const currencies =
      m[1] !== undefined
        ? SYMBOL_CURRENCIES[m[1]]
        : code !== undefined
          ? [code.toUpperCase()]
          : undefined;
    return {
      start: m.index,
      end: m.index + m[0].length,
      value: Number(m[3]),
      text: m[0].trim(),
      ...(m[4] === undefined ? {} : { suffix: m[4] as 'x' | '%' }),
      ...(currencies === undefined ? {} : { currencies }),
    };
  });
}

const kindOf = (field: string): FieldKind =>
  (FIELD_KIND as Readonly<Record<string, FieldKind>>)[field] ?? 'money';

/** Whether a number can be the value of a field: "%" only a percent, "x" only a multiplier. */
function fits(field: string, n: Num): boolean {
  const kind = kindOf(field);
  if (n.suffix === '%') return kind === 'percent';
  if (n.suffix === 'x') return kind === 'multiplier';
  if (n.currencies !== undefined) return kind === 'money';
  return true;
}

const distance = (a: Span, b: Span): number =>
  a.end <= b.start ? b.start - a.end : b.end <= a.start ? a.start - b.end : 0;

/** A fraction for a count is a poor fit: it is paired only when nothing else is left. */
const cost = (f: Named, n: Num): number =>
  distance(f, n) + (kindOf(f.s.field) === 'count' && !Number.isInteger(n.value) ? 1000 : 0);

/**
 * Pairs fields with numbers: as many pairs as fit, then the shortest total distance, then the
 * most numbers that come before their field ("50 spins": a number names its unit after it).
 * Returns, per field, the index of its number or -1.
 */
function pairUp(named: readonly Named[], numbers: readonly Num[]): number[] {
  let best: { pairs: number; total: number; after: number; choice: number[] } | undefined;
  const better = (a: { pairs: number; total: number; after: number }) =>
    best === undefined ||
    a.pairs > best.pairs ||
    (a.pairs === best.pairs &&
      (a.total < best.total || (a.total === best.total && a.after < best.after)));
  // Exhaustive for a sentence; a pathological message falls back to nearest-first.
  if (named.length > 6 || numbers.length > 6) {
    const used = new Set<number>();
    return named.map((f) => {
      const pick = numbers
        .map((n, i) => ({ n, i }))
        .filter(({ n, i }) => !used.has(i) && fits(f.s.field, n))
        .sort((a, b) => cost(f, a.n) - cost(f, b.n) || a.i - b.i)[0];
      if (pick === undefined) return -1;
      used.add(pick.i);
      return pick.i;
    });
  }
  const choice: number[] = [];
  const walk = (k: number, used: Set<number>, pairs: number, total: number, after: number) => {
    if (k === named.length) {
      if (better({ pairs, total, after })) best = { pairs, total, after, choice: [...choice] };
      return;
    }
    const f = named[k] as Named;
    choice.push(-1);
    walk(k + 1, used, pairs, total, after);
    choice.pop();
    numbers.forEach((n, i) => {
      if (used.has(i) || !fits(f.s.field, n)) return;
      used.add(i);
      choice.push(i);
      walk(k + 1, used, pairs + 1, total + cost(f, n), after + (n.start >= f.end ? 1 : 0));
      choice.pop();
      used.delete(i);
    });
  };
  walk(0, new Set(), 0, 0, 0);
  return best?.choice ?? named.map(() => -1);
}

function currencyOf(promotion: ParsedPromotion): string | undefined {
  return promotion.currency;
}

const show = (promotion: ParsedPromotion, field: string, value: unknown): string =>
  valueText(field, value, currencyOf(promotion));

function valueAt(promotion: ParsedPromotion, at: At, field: string, level?: number): unknown {
  if (at === 'promotion') return (promotion as unknown as Record<string, unknown>)[field];
  const component = promotion.components[at] as unknown as Record<string, unknown> | undefined;
  if (level === undefined) return component?.[field];
  const levels = component?.['levels'] as readonly Record<string, unknown>[] | undefined;
  return levels?.[level]?.[field];
}

/** "Level 2 (Second deposit): " for an edit of a level value, or nothing. */
function levelHead(promotion: ParsedPromotion, at: At, level: number | undefined): string {
  if (level === undefined || at === 'promotion') return '';
  const condition = valueAt(promotion, at, 'condition', level);
  return `Level ${String(level + 1)}${typeof condition === 'string' ? ` (${condition})` : ''}: `;
}

/** Which component a clause edits, or a reply asking which one. */
function componentFor(
  promotion: ParsedPromotion,
  field: string,
  clause: string,
): number | { ask: string } {
  const count = promotion.components.length;
  const part = PART.exec(clause);
  if (part !== null) {
    const index = Number(part[1]) - 1;
    if (index >= 0 && index < count) return index;
    return {
      ask: `This promotion has ${String(count)} parts; say "part 1" to "part ${String(count)}".`,
    };
  }
  if (count === 1) return 0;
  const having = promotion.components.flatMap((c, i) => (field in c ? [i] : []));
  if (having.length === 1) return having[0] as number;
  const columns = promotion.components.flatMap((c, i) => {
    const row = ROWS.find((r) => r.id === rowOf(c.logic));
    return row !== undefined && (row.columns as readonly string[]).includes(field) ? [i] : [];
  });
  if (columns.length === 1) return columns[0] as number;
  return {
    ask: `This promotion has ${String(count)} parts. Which one should change? For example: "${fieldLabel(field).toLowerCase()} 20 on part 1".`,
  };
}

/** The limit an "up to" amount sets, by the percent named with it ("match ... up to"). */
const CAP_OF: Readonly<Record<string, string>> = {
  match_percent: 'max_bonus',
  cashback_percent: 'max_amount',
};
const CAPS = ['max_bonus', 'max_amount'] as const;

/** Everything one message asks for, gathered clause by clause. */
interface Gathered {
  /** Edits in the order they are written. */
  readonly edits: { readonly pos: number; readonly ops: PatchOp[]; readonly said: string }[];
  /** Parts not changed, with why ("already 100%", "must be a whole number"). */
  readonly notes: string[];
  /** Questions back, for a part that could not be resolved. */
  readonly asks: string[];
  /** Numbers that went to no field. */
  readonly unused: string[];
  /** Money stated with a currency: checked against the promotion's currency at the end. */
  readonly money: { readonly label: string; readonly n: Num }[];
  /** A reason the whole message changes nothing. */
  stop?: string;
  /** Something edit-like was said (a field, an "x" number, wager-free, an "up to" amount). */
  recognised: boolean;
}

function wagerFree(promotion: ParsedPromotion, clause: string, pos: number, g: Gathered): void {
  const target = componentFor(promotion, 'is_wager_free', clause);
  if (typeof target !== 'number') {
    g.stop ??= target.ask;
    return;
  }
  if (valueAt(promotion, target, 'is_wager_free') === true) {
    g.notes.push('It is already wager-free.');
    return;
  }
  const component = promotion.components[target] as unknown as Record<string, unknown>;
  const ops: PatchOp[] = [{ op: 'set', at: target, field: 'is_wager_free', value: true }];
  for (const field of ['wagering_requirement', 'wagering_applies_to']) {
    if (field in component) ops.push({ op: 'remove', at: target, field });
  }
  g.edits.push({ pos, ops, said: 'Made it wager-free (no wagering requirement)' });
}

/** One named field: set to the number paired with it, or removed when a remove word is before it. */
function editField(
  promotion: ParsedPromotion,
  clause: string,
  synonym: Synonym,
  pos: number,
  n: Num | undefined,
  removing: boolean,
  g: Gathered,
): void {
  const { field } = synonym;
  const label = fieldLabel(field);
  let at: At = 'promotion';
  if (synonym.at === 'component') {
    const target = componentFor(promotion, field, clause);
    if (typeof target !== 'number') {
      g.stop ??= target.ask;
      return;
    }
    at = target;
  }
  const current = valueAt(promotion, at, field);

  if (n === undefined) {
    if (!removing) return;
    if (current === undefined) {
      g.notes.push(`${label} is not set, so there is nothing to remove.`);
      return;
    }
    g.edits.push({
      pos,
      ops: [{ op: 'remove', at, field }],
      said: `Removed ${label.toLowerCase()} (was ${show(promotion, field, current)})`,
    });
    return;
  }

  const kind = kindOf(field);
  const value = n.value;
  if (kind === 'count' && !Number.isInteger(value)) {
    g.notes.push(`${label} must be a whole number, so ${n.text} was not used.`);
    return;
  }
  if (!fieldSchema(kind).safeParse(value).success) {
    g.notes.push(`${n.text} is not a valid ${label.toLowerCase()}.`);
    return;
  }
  if (n.currencies !== undefined) g.money.push({ label, n });
  if (current === value) {
    g.notes.push(`${label} is already ${show(promotion, field, value)}.`);
    return;
  }
  const ops: PatchOp[] = [{ op: 'set', at, field, value }];
  // A wagering requirement and "wager-free" cannot both stand.
  if (field === 'wagering_requirement' && valueAt(promotion, at, 'is_wager_free') === true) {
    ops.push({ op: 'remove', at, field: 'is_wager_free' });
  }
  const from = current === undefined ? 'not set' : show(promotion, field, current);
  g.edits.push({ pos, ops, said: `${label}: ${from} → ${show(promotion, field, value)}` });
}

/**
 * The limit an "up to" amount sets: the cap of a percent named in the same clause ("match ... up
 * to 300"), else the one cap the component already has. Undefined when that is not clear.
 */
function capFor(promotion: ParsedPromotion, clause: string, named: readonly Named[]) {
  const partners = [...new Set(named.flatMap((f) => CAP_OF[f.s.field] ?? []))];
  if (partners.length === 1) return partners[0];
  if (partners.length > 1) return undefined;
  const target = componentFor(promotion, 'max_bonus', clause);
  if (typeof target !== 'number') return undefined;
  const have = CAPS.filter((c) => valueAt(promotion, target, c) !== undefined);
  return have.length === 1 ? have[0] : undefined;
}

/**
 * One clause: each field it names is paired with the number that fits it best (by kind, then
 * position); "no wagering" alongside other edits is one more edit. A number left over is a
 * wagering requirement when it has "x", the cap when "up to" is before it, and otherwise named
 * in the reply as not used. Nothing is guessed.
 */
function editClause(promotion: ParsedPromotion, clause: string, g: Gathered): void {
  let text = clause;
  const free = WAGER_FREE.exec(text);
  if (free !== null) {
    g.recognised = true;
    wagerFree(promotion, text, free.index, g);
    text = text.replace(WAGER_FREE, (m) => ' '.repeat(m.length));
  }
  // "part 2" names a component, not a value; blank it out but keep the positions.
  const bare = text.replace(new RegExp(PART.source, 'g'), (m) => ' '.repeat(m.length));
  const numbers = numbersIn(bare);
  const named = fieldsIn(bare);
  if (named.length > 0) g.recognised = true;
  const pairs = pairUp(named, numbers);
  const used = new Set(pairs.filter((i) => i >= 0));
  named.forEach((f, k) => {
    const n = numbers[pairs[k] as number];
    const removing = REMOVE_BEFORE.test(bare.slice(0, f.start));
    editField(promotion, clause, f.s, Math.min(f.start, n?.start ?? f.start), n, removing, g);
  });
  numbers.forEach((n, i) => {
    if (used.has(i)) return;
    if (n.suffix === 'x' && !named.some((f) => f.s.field === 'wagering_requirement')) {
      g.recognised = true;
      editField(promotion, clause, WAGERING, n.start, n, false, g);
      return;
    }
    if (UP_TO_BEFORE.test(bare.slice(0, n.start)) && fits('max_bonus', n)) {
      g.recognised = true;
      const cap = capFor(promotion, clause, named);
      if (cap === undefined) {
        g.asks.push(
          `Which limit is ${n.text}: max bonus or max cashback? Say it with the name, for example "max bonus ${String(n.value)}".`,
        );
        return;
      }
      editField(promotion, clause, synonymOf(cap), n.start, n, false, g);
      return;
    }
    g.unused.push(n.text);
  });
}

/** The currency op a message implies, or a reply when its currency cannot be used. */
function currencyCheck(
  promotion: ParsedPromotion,
  money: Gathered['money'],
): { op?: PatchOp; said?: string; stop?: string } {
  if (money.length === 0) return {};
  const current = currencyOf(promotion);
  if (current !== undefined) {
    const wrong = money.find((m) => !(m.n.currencies ?? []).includes(current));
    if (wrong === undefined) return {};
    return {
      stop: `This promotion is in ${current}, and ${wrong.n.text} is ${(wrong.n.currencies ?? []).join(' or ')}, so nothing changed. I do not convert currencies. Say the amount in ${current}, for example "${wrong.label.toLowerCase()} ${String(wrong.n.value)}".`,
    };
  }
  let common: readonly string[] = money[0]?.n.currencies ?? [];
  for (const m of money) common = common.filter((c) => (m.n.currencies ?? []).includes(c));
  const first = money[0] as Gathered['money'][number];
  if (common.length === 0) {
    return {
      stop: 'The amounts are in different currencies, so nothing changed. Say every amount in one currency.',
    };
  }
  if (common.length > 1) {
    return {
      stop: `Which currency is ${first.n.text}: ${common.join(', ')}? Nothing changed. Say it with the code, for example "${first.label.toLowerCase()} ${String(first.n.value)} ${common[0] as string}".`,
    };
  }
  const code = common[0] as string;
  return {
    op: { op: 'set', at: 'promotion', field: 'currency', value: code },
    said: `Currency: not set → ${code} (for every amount in this promotion)`,
  };
}

function edit(promotion: ParsedPromotion, message: string): Interpretation | undefined {
  const g: Gathered = {
    edits: [],
    notes: [],
    asks: [],
    unused: [],
    money: [],
    recognised: false,
  };
  for (const clause of message.split(/[,;]|\band\b|\bthen\b/)) {
    if (clause.trim() === '') continue;
    editClause(promotion, clause, g);
  }
  if (g.stop !== undefined) return { intent: 'edit', reply: g.stop };

  const edits = [...g.edits].sort((a, b) => a.pos - b.pos);
  const ops = edits.flatMap((e) => e.ops);
  const said = edits.map((e) => e.said);
  // "No wagering" and a wagering requirement in one message contradict each other.
  const freed = ops.filter(
    (o) => o.op === 'set' && o.field === 'is_wager_free' && o.value === true,
  );
  if (
    freed.some((f) =>
      ops.some((o) => o.op === 'set' && o.field === 'wagering_requirement' && o.at === f.at),
    )
  ) {
    return {
      intent: 'edit',
      reply:
        'You asked for no wagering and for a wagering requirement at once, so nothing changed. Say which one you want.',
    };
  }
  if (ops.length > 0) {
    const currency = currencyCheck(promotion, g.money);
    if (currency.stop !== undefined) return { intent: 'edit', reply: currency.stop };
    if (currency.op !== undefined) ops.push(currency.op);
    if (currency.said !== undefined) said.push(currency.said);
  }

  const lines: string[] = [];
  if (ops.length > 0) lines.push(`Done. ${said.join('; ')}.`);
  if (g.notes.length > 0) lines.push(`Not changed: ${g.notes.join(' ')}`);
  lines.push(...g.asks);
  if (g.unused.length > 0 && g.recognised) {
    const list = g.unused.join(', ');
    lines.push(
      `I did not use ${list}: I could not tell which value ${g.unused.length === 1 ? 'it is' : 'they are'} for. Say the value name with the number, for example "max win 100".`,
    );
  }
  if (lines.length === 0) return undefined;
  return { intent: 'edit', reply: lines.join('\n'), ...(ops.length > 0 ? { patch: { ops } } : {}) };
}

function reasonsFor(reasons: readonly Reason[], field: string | undefined): Reason[] {
  return field === undefined ? [...reasons] : reasons.filter((r) => r.field === field);
}

function why(context: ChatContext, message: string): Interpretation {
  const synonym = fieldIn(message);
  const field = synonym?.field;
  const found = reasonsFor(context.reasons, field);
  if (field !== undefined && found.length === 0) {
    return {
      intent: 'why',
      reply: `${fieldLabel(field)} is not set: no competitor promotion on this line states it, so it was left out rather than guessed. You can set it, for example "${fieldLabel(field).toLowerCase()} 20".`,
    };
  }
  if (found.length === 0) {
    return { intent: 'why', reply: 'There is no recorded reason for this promotion.' };
  }
  return { intent: 'why', reply: found.map((r) => r.text).join('\n') };
}

/** The generator's reason for a field, looking through chat edits, limits and rule repairs. */
function generated(reason: Reason): Extract<Reason, { kind: 'value' }> | undefined {
  if (reason.kind === 'value') return reason;
  if (
    (reason.kind === 'edited' || reason.kind === 'limit' || reason.kind === 'rule') &&
    reason.previous !== undefined
  ) {
    return generated(reason.previous);
  }
  return undefined;
}

function alternatives(context: ChatContext): Interpretation {
  const lines = context.reasons.flatMap((reason) => {
    const g = generated(reason);
    if (g === undefined) return [];
    const now = valueAt(context.promotion, reason.at, reason.field);
    const label = fieldLabel(reason.field);
    const shown = (v: unknown) => show(context.promotion, reason.field, v);
    const conservative = g.stance === 'conservative' ? g.value : g.alternative.value;
    const aggressive = g.stance === 'aggressive' ? g.value : g.alternative.value;
    const best = bestValue(
      reason.field as DirectedField,
      g.sources.map((s) => s.value as number),
    );
    const difference = differenceFromBest(
      reason.field,
      aggressive,
      best,
      context.promotion.currency,
    );
    const versus =
      difference === undefined
        ? `the same as the best competitor value, ${shown(best)}`
        : `${difference} than the best competitor value, ${shown(best)}`;
    return [
      `${label}: now ${now === undefined ? 'not set' : shown(now)}. Conservative (competitor median): ${shown(conservative)}. Aggressive (${versus}): ${shown(aggressive)}.`,
    ];
  });
  if (lines.length === 0) {
    return {
      intent: 'alternatives',
      reply:
        'There are no competitor values behind this promotion, so I have no alternatives to compare. You can set values yourself, for example "max bonus 200".',
    };
  }
  return {
    intent: 'alternatives',
    reply: `${lines.join('\n')}\nTo switch, name the value, for example "wagering 30x". The current version stays until you change it.`,
  };
}

/** Headline facts, in the order an offer is usually read. */
const HEADLINE_FIELDS = [
  'match_percent',
  'max_bonus',
  'spins_count',
  'cashback_percent',
  'reward_amount',
  'prize_pool',
] as const;

const SIGNIFICANT_FIELDS = [
  'wagering_requirement',
  'wagering_applies_to',
  'is_wager_free',
  'max_win',
  'expiry_days',
  'spin_value',
  'max_amount',
] as const;

function headlinePart(promotion: ParsedPromotion, field: string, value: unknown): string {
  const v = show(promotion, field, value);
  switch (field) {
    case 'match_percent':
      return `${v} deposit match`;
    case 'max_bonus':
      return `up to ${v}`;
    case 'spins_count':
      return `${v} free spins`;
    case 'cashback_percent':
      return `${v} cashback`;
    default:
      return `${fieldLabel(field).toLowerCase()} ${v}`;
  }
}

/**
 * Template text from the fields: a headline, the significant terms, and the full terms. `remove`:
 * words a rule repair took out of the promotion's text, taken out of the headline and terms lines
 * too (they never sit in a value: a word that does is never removed).
 */
export function draftCopy(promotion: ParsedPromotion, remove: readonly string[] = []): string {
  const facts = promotion.components.flatMap((c) =>
    HEADLINE_FIELDS.flatMap((f) => {
      const value = (c as unknown as Record<string, unknown>)[f];
      return value === undefined ? [] : [headlinePart(promotion, f, value)];
    }),
  );
  const headline = facts.length === 0 ? promotion.name : facts.join(' + ');
  const significant = [
    ...promotion.components.flatMap((c) =>
      SIGNIFICANT_FIELDS.flatMap((f) => {
        const value = (c as unknown as Record<string, unknown>)[f];
        if (value === undefined) return [];
        if (f === 'is_wager_free') return value === true ? ['No wagering requirement.'] : [];
        return [`${fieldLabel(f)}: ${show(promotion, f, value)}.`];
      }),
    ),
    ...(promotion.min_deposit === undefined
      ? []
      : [`Minimum deposit: ${show(promotion, 'min_deposit', promotion.min_deposit)}.`]),
    ...(promotion.new_customers_only === true ? ['New customers only.'] : []),
  ];
  return [
    `Headline: ${scrub(headline, remove)}`,
    `Significant terms: ${significant.length === 0 ? 'none stated yet.' : scrub(significant.join(' '), remove)}`,
    'Full terms:',
    promotion.raw_text,
  ].join('\n');
}

/** The words a rule repair took out that the promotion's text still leaves out. */
const stillRemoved = (context: ChatContext): string[] =>
  removedWords(context.reasons).filter((w) => !containsWord(context.promotion.raw_text, w));

export const HELP_REPLY = [
  'I can do four things with this promotion:',
  '- change a value, for example "make it 50 spins", "wagering 30x", "max bonus 500", "min deposit 20", "cashback 15%", or "remove max win";',
  '- explain why a value was chosen, for example "why 35x wagering?";',
  '- show alternatives from the other stance: "show alternatives";',
  '- draft the copy and terms: "draft the terms".',
  'I cannot change the name or write text into the promotion: every change is to a value.',
].join('\n');

/** A question is answered, never applied; one that reads like an edit says how to make it. */
function question(context: ChatContext, text: string): Interpretation {
  if (ALTERNATIVES.test(text)) return alternatives(context);
  if (DRAFT.test(text) && !WHY.test(text))
    return { intent: 'draft', reply: draftCopy(context.promotion, stillRemoved(context)) };
  const answer = why(context, text);
  if (edit(context.promotion, text)?.patch === undefined) return answer;
  return {
    intent: 'why',
    reply: `${answer.reply}\nNothing changed: that reads as a question. To change a value, say it as a request without a question mark, for example "make it 50 spins".`,
  };
}

export const deterministicInterpreter: ChatInterpreter = {
  interpret(message, context) {
    const text = normalise(message);
    let result: Interpretation;
    if (isQuestion(text)) result = question(context, text);
    else if (WHY.test(text) || (REASON.test(text) && !EDIT_VERB.test(text))) {
      result = why(context, text);
    } else if (ALTERNATIVES.test(text)) result = alternatives(context);
    else
      result =
        edit(context.promotion, text) ??
        (DRAFT.test(text)
          ? { intent: 'draft', reply: draftCopy(context.promotion, stillRemoved(context)) }
          : { intent: 'help', reply: HELP_REPLY });
    return Promise.resolve(result);
  },
};

// ---------------------------------------------------------------------------------------------
// The handler

export interface ChatTurnInput {
  readonly message: string;
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  readonly compliance: ComplianceContext;
  readonly interpreter?: ChatInterpreter;
}

export interface ChatTurn {
  readonly intent: Intent;
  /** Stored as a chat message only, never as promotion content. */
  readonly reply: string;
  /** Present only when the promotion changed. */
  readonly patch?: Patch;
  /** The input promotion, or `applyPatch(input, patch)`; nothing else. */
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  /** Present only when the promotion changed: the re-check of the patched promotion. */
  readonly report?: ComplianceReport;
}

/**
 * Checks one generated promotion (no judge: no model call is made). It is a draft: it has no page
 * yet, so the terms-link rule is not assessed for it (backlog design 2026-12-01, item 12).
 */
export function checkGenerated(
  promotion: ParsedPromotion,
  compliance: ComplianceContext,
): Promise<ComplianceReport> {
  return checkPromotion({
    promotion,
    observedOn: compliance.observedOn,
    jurisdictions: compliance.jurisdictions,
    ruleset: compliance.ruleset,
    draft: true,
  });
}

/**
 * The rules an edit newly breaks, in plain words. A chat edit is the operator's explicit choice:
 * it is never repaired to fit a rule; the reply names each rule it breaks, and the check flags it.
 * `applied` false is a check only: nothing was kept, so the words say what the change would break.
 */
export function newlyBroken(
  before: ParsedPromotion,
  report: ComplianceReport,
  compliance: ComplianceContext,
  applied = true,
): string | undefined {
  const was = new Set(
    checkMechanical({ promotion: before, ...compliance })
      .filter((r) => r.outcome === 'breach')
      .map((r) => r.rule_id),
  );
  const now: RuleResult[] = report.results.filter(
    (r) => r.outcome === 'breach' && !was.has(r.rule_id),
  );
  if (now.length === 0) return undefined;
  const named = now.map(
    (r) => `${ruleName({ id: r.rule_id, jurisdiction: r.jurisdiction })} (${r.text})`,
  );
  return applied
    ? `This change breaks ${named.join(' and ')}. It is kept as you asked; the compliance check flags it.`
    : `This change would break ${named.join(' and ')}.`;
}

/** Plain words for a jurisdiction (or the operator's own rules) that was not fully assessed. */
function coverageNote(c: Coverage): string | undefined {
  if (c.status === 'covered') return undefined;
  const who = c.jurisdiction === INTERNAL ? 'Your own rules' : c.jurisdiction;
  if (c.status === 'partial') {
    return `${who}: only partly assessed (some rules are still under review).`;
  }
  if (c.reason === 'no_ruleset') return `${who}: not assessed (there are no rules for it).`;
  return `${who}: not assessed yet (its rules are still under review).`;
}

const rules = (n: number): string => `${String(n)} ${n === 1 ? 'rule' : 'rules'}`;

/**
 * One plain line about a report. A rule or a jurisdiction that was not assessed is named as not
 * assessed, never left out and never called passed (CLAUDE.md rule 7, decision 30).
 */
export function complianceLine(report: ComplianceReport): string {
  const breaches = report.results.filter((r) => r.outcome === 'breach');
  const notAssessed = report.results.filter((r) => r.outcome === 'not_assessed').length;
  const checked = report.results.filter((r) => r.outcome === 'no_breach').length;
  const rest = notAssessed === 0 ? '' : `; ${rules(notAssessed)} could not be assessed`;
  let head: string;
  if (breaches.length > 0) {
    head = `Compliance re-checked: breaks ${breaches.map((r) => `${r.rule_id} (${r.text})`).join('; ')}${rest}.`;
  } else if (report.results.length === 0) {
    head = 'Compliance re-checked: no active rule applies, so nothing was assessed.';
  } else if (checked === 0) {
    head = `Compliance re-checked: nothing was checked${rest}.`;
  } else {
    head = `Compliance re-checked: no breach of the ${rules(checked)} that could be checked${rest}.`;
  }
  const notes = report.coverage.flatMap((c) => coverageNote(c) ?? []);
  return [head, ...notes].join(' ');
}

/** The reasons after a patch: each touched field's reason becomes an "edited" one. */
export function recordEdits(
  reasons: readonly Reason[],
  patch: Patch,
  before: ParsedPromotion,
  via?: 'calculator',
): Reason[] {
  const where = via === 'calculator' ? 'in the calculator' : 'in chat';
  let out = [...reasons];
  // How many levels each component has as the ops run (a level op changes it for the next op).
  const counts = new Map<number, number>();
  const countOf = (at: number): number => {
    const known = counts.get(at);
    if (known !== undefined) return known;
    const levels = (before.components[at] as unknown as Record<string, unknown> | undefined)?.[
      'levels'
    ];
    return Array.isArray(levels) ? levels.length : 0;
  };
  /** The reasons of every value of a new level, as set in chat. */
  const newLevel = (at: number, index: number, level: NewLevel): Reason[] =>
    Object.entries(level.values).map(([field, value]) => ({
      kind: 'edited',
      at,
      level: index,
      field,
      value,
      ...(via === undefined ? {} : { via }),
      text: `Level ${String(index + 1)} (${level.condition}): ${fieldLabel(field)} ${valueText(field, value, before.currency)}: you set it ${where} (new level).`,
    }));
  for (const op of patch.ops) {
    if (op.op === 'set_levels') {
      const named = new Set(op.levels.flatMap((l) => Object.keys(l.values)));
      out = out.filter((r) => r.at !== op.at || (r.level === undefined && !named.has(r.field)));
      op.levels.forEach((l, i) => out.push(...newLevel(op.at, i, l)));
      counts.set(op.at, op.levels.length);
      continue;
    }
    if (op.op === 'add_level') {
      const index = countOf(op.at);
      out.push(...newLevel(op.at, index, op));
      counts.set(op.at, index + 1);
      continue;
    }
    if (op.op === 'remove_level') {
      const left = countOf(op.at) - 1;
      out = out.flatMap((r): Reason[] => {
        if (r.at !== op.at || r.level === undefined) return [r];
        if (r.level === op.level) return [];
        const level = r.level > op.level ? r.level - 1 : r.level;
        if (left >= 2) return [{ ...r, level }];
        // One level left: its values are the component's again.
        return [Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'level')) as Reason];
      });
      counts.set(op.at, left);
      continue;
    }
    const previous = out.find(
      (r) => r.at === op.at && r.field === op.field && r.level === op.level,
    );
    out = out.filter((r) => r !== previous);
    const was = valueAt(before, op.at, op.field, op.level);
    const label = `${levelHead(before, op.at, op.level)}${fieldLabel(op.field)}`;
    const shown = (v: unknown) => valueText(op.field, v, before.currency);
    out.push({
      kind: 'edited',
      at: op.at,
      ...(op.level === undefined ? {} : { level: op.level }),
      field: op.field,
      ...(op.op === 'set' ? { value: op.value } : {}),
      ...(previous === undefined ? {} : { previous }),
      ...(via === undefined ? {} : { via }),
      text:
        op.op === 'set'
          ? `${label} ${shown(op.value)}: you set it ${where}${was === undefined ? '' : ` (it was ${shown(was)})`}.${previous === undefined ? '' : ` Before that: ${previous.text}`}`
          : `${label}: you removed it ${where}.${previous === undefined ? '' : ` Before that: ${previous.text}`}`,
    });
  }
  return out;
}

/** A field's shared label, or nothing for a field that has none: a key is never shown. */
const knownLabel = (field: unknown): string | undefined =>
  typeof field === 'string' ? FIELD_LABEL[field] : undefined;

/**
 * Why a patch was refused, in plain words with the shared field labels. Never the validation
 * error text: that names field keys and schema terms. Without a promotion, only the field and
 * value problems are named (a component number cannot be checked).
 */
export function whyRefused(promotion: ParsedPromotion | undefined, patch: Patch): string {
  const ops: readonly unknown[] = Array.isArray(patch.ops) ? patch.ops : [];
  const lines = new Set<string>();
  for (const op of ops) {
    const at = (op as { at?: unknown } | null)?.at;
    if (
      promotion !== undefined &&
      typeof at === 'number' &&
      Number.isInteger(at) &&
      at >= promotion.components.length
    ) {
      lines.add(`This promotion has no part ${String(at + 1)}.`);
    }
    const level = (op as { level?: unknown } | null)?.level;
    if (promotion !== undefined && typeof at === 'number' && typeof level === 'number') {
      const levels = (promotion.components[at] as unknown as Record<string, unknown> | undefined)?.[
        'levels'
      ];
      const count = Array.isArray(levels) ? levels.length : 0;
      if (count === 0) lines.add(`Part ${String(at + 1)} has no levels.`);
      else if (level >= count)
        lines.add(`Part ${String(at + 1)} has no level ${String(level + 1)}.`);
    }
    const field = (op as { field?: unknown } | null)?.field;
    if (promotion !== undefined && typeof at === 'number' && level === undefined) {
      const levels = (promotion.components[at] as unknown as Record<string, unknown> | undefined)?.[
        'levels'
      ];
      const label = knownLabel(field);
      if (
        Array.isArray(levels) &&
        label !== undefined &&
        levels.some((l) => (l as Record<string, unknown>)[field as string] !== undefined)
      ) {
        lines.add(`${label} is set for each level: change it on each level.`);
      }
    }
  }
  const parsed = patchSchema.safeParse(patch);
  for (const issue of parsed.success ? [] : parsed.error.issues) {
    const [root, index, key] = issue.path;
    if (root !== 'ops' || typeof index !== 'number') continue;
    const field = (ops[index] as { field?: unknown } | null)?.field;
    const label = knownLabel(field);
    if (key === 'field') {
      lines.add(
        label === undefined
          ? 'That value cannot be changed in chat.'
          : `${label} cannot be changed in chat.`,
      );
    } else if (key === 'value' && field === 'eligible_games') {
      lines.add(
        `${label ?? 'Eligible games'}: give a list of 1 to 20 game names, one item per game, each at most 60 characters.`,
      );
    } else if (key === 'value') {
      lines.add(
        label === undefined
          ? 'A value given cannot be used.'
          : `${label}: that value cannot be used.`,
      );
    }
  }
  if (lines.size === 0) lines.add('The changed promotion would not be valid.');
  return [...lines].join(' ');
}

/**
 * One chat turn. The only way the promotion changes is `applyPatch(promotion, patch)`; a patch
 * that fails validation changes nothing and the reply says why. The reply is never written into
 * the promotion.
 */
export async function chatTurn(input: ChatTurnInput): Promise<ChatTurn> {
  const interpreter = input.interpreter ?? deterministicInterpreter;
  const { promotion, reasons } = input;
  const result = await interpreter.interpret(input.message, { promotion, reasons });
  if (result.patch === undefined) {
    return { intent: result.intent, reply: result.reply, promotion, reasons };
  }
  let patched: ParsedPromotion;
  try {
    // Words a rule repair took out of the generated text stay out of the text rendered again,
    // while that rule is still in the rule set.
    const ruleIds = new Set(input.compliance.ruleset.rules.map((r) => r.id));
    patched = applyPatch(promotion, result.patch, { remove: removedWords(reasons, ruleIds) });
  } catch {
    return {
      intent: result.intent,
      reply: `I could not make that change, so nothing changed. ${whyRefused(promotion, result.patch)}`,
      promotion,
      reasons,
    };
  }
  const report = await checkGenerated(patched, input.compliance);
  const broken = newlyBroken(promotion, report, input.compliance);
  return {
    intent: result.intent,
    reply: [result.reply, ...(broken === undefined ? [] : [broken]), complianceLine(report)].join(
      '\n',
    ),
    patch: result.patch,
    promotion: patched,
    reasons: recordEdits(reasons, result.patch, promotion),
    report,
  };
}

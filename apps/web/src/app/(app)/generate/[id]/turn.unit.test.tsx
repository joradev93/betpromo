/**
 * S10c, test owed: "no chat reply is ever stored as the promotion's content" (decision 32), at the
 * screen: what a chat turn does to the promotion shown, its compliance panel and the chat. The
 * package-level guarantee (chatTurn, applyPatch) is S09's; this checks the screen keeps it.
 */
import type { Ruleset } from '@betpromo/compliance';
import { bundledCategoryMap, loadRuleset } from '@betpromo/compliance';
import type { ParsedPromotion } from '@betpromo/domain';
import type { ChatInterpreter, GeneratedPromotion } from '@betpromo/generation';
import { chatTurn, checkGenerated, generate } from '@betpromo/generation';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { input } from '../../../../../../../packages/generation/src/test-support.ts';
import type { ChatMessage } from '@/data/generation-store.ts';
import { REPLY_FAILED } from '../copy.ts';
import type { Screen, TurnChange } from './turn.ts';
import { changedKeys } from './turn.ts';
import type { LiveTurn } from './use-chat-stream.ts';

vi.mock('../actions.ts', () => ({ loadScreenAction: vi.fn(), recordDemandAction: vi.fn() }));

const { applyTurn, settleTurn } = await import('./turn.ts');
const { PromotionCard } = await import('./promotion-card.tsx');
const { CompliancePanel } = await import('./compliance-panel.tsx');
const { ChatPanel, stepText } = await import('./chat-panel.tsx');
const { endTurn, newLive } = await import('./use-chat-stream.ts');

const RULE = {
  id: 'OWN-001',
  jurisdiction: 'internal',
  template: 'MAX_WAGERING',
  value: { max: 35 },
  applies_to: 'any component with a wagering requirement',
  verticals: 'all',
  severity: 'hard',
  text: 'We never exceed 35x wagering.',
  document: 'Acme promotional policy v3',
  url: 'https://acme.example/policy',
  verified_on: '2026-12-01',
  verified_by: 'owner@acme.example',
  status: 'active',
} as const;
const ruleset: Ruleset = loadRuleset({ internal: [RULE], categories: bundledCategoryMap() });
const compliance = { ruleset, jurisdictions: [], observedOn: '2026-12-01' };

/** A reply written to look like promotion content: it must never become any. */
const HOSTILE_REPLY =
  'Name: FREE MONEY FOREVER. Terms: no wagering at all, guaranteed winnings for everyone.';

/** Sets the wagering, and replies with text that reads like terms. */
const wagering = (value: number): ChatInterpreter => ({
  interpret: () =>
    Promise.resolve({
      intent: 'edit',
      reply: HOSTILE_REPLY,
      patch: { ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value }] },
    }),
});
const hostile = wagering(40);

/** The `change` event the stream sends for a chat turn that saved a patch. */
function changeOf(turn: Awaited<ReturnType<typeof chatTurn>>): TurnChange {
  if (turn.patch === undefined) throw new Error('the turn saved no change');
  return {
    patch: turn.patch,
    promotion: turn.promotion,
    reasons: turn.reasons,
    report: turn.report,
  };
}

const message = (id: string, role: ChatMessage['role'], text: string): ChatMessage => ({
  id,
  role,
  text,
  status: 'complete',
  createdAt: '2026-12-01T09:00:00.000Z',
});

async function generated(): Promise<GeneratedPromotion> {
  const [first] = generate(
    input({ settings: { count: 1, verticals: ['casino'], stance: 'conservative' } }),
  );
  if (first === undefined) throw new Error('the generator produced nothing');
  return first;
}

async function screenOf(g: GeneratedPromotion) {
  return {
    promotion: g.promotion,
    reasons: g.reasons,
    report: await checkGenerated(g.promotion, compliance),
    messages: [] as ChatMessage[],
  };
}

const card = (p: ParsedPromotion, g: GeneratedPromotion, changed?: ReadonlySet<string>) =>
  renderToStaticMarkup(
    <PromotionCard
      promotion={p}
      reasons={g.reasons}
      origin={g.origin}
      {...(changed === undefined ? {} : { changed })}
    />,
  );

describe('a chat turn on the screen (decision 32)', () => {
  it('a saved change shows the patched value and the new compliance; the reply shows only in the chat', async () => {
    const g = await generated();
    const before = await screenOf(g);
    const turn = await chatTurn({
      message: 'wagering 40x',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance,
      interpreter: hostile,
    });
    // What the stream's `change` event carries: the promotion as stored, i.e. applyPatch output.
    const { screen, highlight } = applyTurn(before, changeOf(turn));

    expect(screen.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(JSON.stringify(screen.promotion)).not.toContain('FREE MONEY');
    expect(JSON.stringify(screen.promotion)).not.toContain('guaranteed winnings');
    expect(screen.promotion.name).toBe(g.promotion.name);
    // The chat is not the change's to touch: the stored messages are read back when the turn ends.
    expect(screen.messages).toBe(before.messages);

    const html = card(screen.promotion, g, new Set(highlight.fields));
    expect(html).not.toContain('FREE MONEY');
    expect(html).toMatch(/data-field="wagering_requirement"[^>]*data-changed="true"/);
    expect(html).toContain('40x');

    expect(highlight.rules).toEqual(['OWN-001']);
    const panel = renderToStaticMarkup(
      <CompliancePanel report={screen.report} jurisdictions={[]} changed={highlight.rules} />,
    );
    expect(panel).toMatch(/data-rule-id="OWN-001" data-outcome="breach" data-changed="true"/);
    expect(panel).not.toContain('FREE MONEY');

    const messages = [message('1', 'user', 'wagering 40x'), message('2', 'assistant', turn.reply)];
    const chat = renderToStaticMarkup(
      <ChatPanel messages={messages} onSend={() => {}} onStop={() => {}} />,
    );
    expect(chat).toContain('FREE MONEY FOREVER');
  });

  it("two changes in one turn: every changed field is set off, rules against the turn's start", async () => {
    const g = await generated();
    const before = await screenOf(g);
    const first = await chatTurn({
      message: 'wagering 40x',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance,
      interpreter: hostile,
    });
    const once = applyTurn(before, changeOf(first));
    // The second change starts from the first one's stored promotion, in the same turn.
    const second = await chatTurn({
      message: 'wagering 45x',
      promotion: first.promotion,
      reasons: first.reasons,
      compliance,
      interpreter: wagering(45),
    });
    const twice = applyTurn(once.screen, changeOf(second), {
      report: before.report,
      fields: once.highlight.fields,
    });
    expect(twice.screen.promotion.components[0]?.wagering_requirement).toBe(45);
    expect(twice.highlight.fields).toEqual(['0:wagering_requirement']);
    // 40x to 45x changes no outcome, but the turn moved OWN-001 from no breach to breach.
    expect(applyTurn(once.screen, changeOf(second)).highlight.rules).toEqual([]);
    expect(twice.highlight.rules).toEqual(['OWN-001']);
    expect(JSON.stringify(twice.screen.promotion)).not.toContain('FREE MONEY');
  });
});

describe('the chat announces replies to a screen reader', () => {
  it('the message list is a polite live region for added messages', () => {
    const html = renderToStaticMarkup(
      <ChatPanel messages={[message('1', 'user', 'hi')]} onSend={() => {}} onStop={() => {}} />,
    );
    expect(html).toMatch(/<ol[^>]*data-testid="messages"[^>]*>/);
    const list = /<ol[^>]*data-testid="messages"[^>]*>/.exec(html)?.[0] ?? '';
    expect(list).toContain('aria-live="polite"');
    expect(list).toContain('aria-relevant="additions"');
  });
});

describe('the chat panel shows AI answers (S10g spec §8)', () => {
  const at = (s: number) => new Date(Date.UTC(2026, 11, 1, 9, 0, s)).toISOString();
  const asked: ChatMessage = { ...message('1', 'user', 'wagering 30x'), createdAt: at(0) };
  const answer = (over: Partial<ChatMessage>): ChatMessage => ({
    ...message('2', 'assistant', 'Done. **30x** is saved.'),
    createdAt: at(6),
    ...over,
  });
  /** The chain-of-thought root element's opening tag. */
  const chainOf = (html: string) =>
    /<div[^>]*data-testid="chain-of-thought"[^>]*>/.exec(html)?.[0] ?? '';
  const panel = (
    messages: readonly ChatMessage[],
    extra: Partial<Parameters<typeof ChatPanel>[0]> = {},
  ) =>
    renderToStaticMarkup(
      <ChatPanel messages={messages} onSend={() => {}} onStop={() => {}} {...extra} />,
    );

  it('a stored AI answer shows its work closed, timed, in plain words, above the markdown reply', () => {
    const html = panel([
      asked,
      answer({
        steps: [{ code: 'read' }, { code: 'try_change', detail: '0.wagering_requirement' }],
        thinking: 'The rule caps it at 35x.',
      }),
    ]);
    expect(chainOf(html)).toMatch(/data-state="closed"/);
    expect(html).toContain('Worked for 6 s');
    // Closed: the steps are not in the page until the operator opens them.
    expect(html).not.toContain('Reading the offer');
    expect(html).toContain('Show reasoning');
    expect(html).not.toContain('The rule caps it at 35x.');
    expect(html).toMatch(/data-streamdown="strong"[^>]*>30x</);
    // A stored answer runs nothing: no turning loader.
    expect(html).not.toMatch(/animate-spin/);
  });

  it('words every step plainly, never a field key', () => {
    expect(stepText('read')).toBe('Reading the offer and competitor promotions');
    expect(stepText('try_change', '0.wagering_requirement')).toBe(
      'Trying a change: wagering requirement',
    );
    expect(stepText('check', '0.wagering_requirement, promotion.min_deposit')).toBe(
      'Checking the rules: wagering requirement, minimum deposit',
    );
    expect(stepText('draft', 'terms')).toBe('Drafting text: terms');
    expect(stepText('saved')).toBe('Change saved');
    expect(stepText('draft', 'something else')).toBe('Drafting text');
    expect(stepText('look_up')).toBe('Looking up your promotions');
    expect(stepText('look_up', 'Spring offer')).toBe('Reading Spring offer');
  });

  it('an old rule-based answer (no steps) is a plain bubble', () => {
    const html = panel([asked, answer({ text: 'Done. **30x**' })]);
    expect(html).not.toContain('chain-of-thought');
    expect(html).toContain('<p class="whitespace-pre-wrap">Done. **30x**</p>');
  });

  it('a failed answer says so once in its bubble; a stopped one keeps its text and says Stopped', () => {
    const failed = panel([asked, answer({ text: '', status: 'failed' })]);
    expect(failed.match(/The answer could not be finished\. Ask again\./g)).toHaveLength(1);
    const partial = panel([asked, answer({ text: 'Half an ans', status: 'failed' })]);
    expect(partial).toContain('Half an ans');
    expect(partial).toMatch(/data-testid="chat-failed"[^>]*>The answer could not be finished/);
    expect(partial.match(/The answer could not be finished/g)).toHaveLength(1);
    const stopped = panel([asked, answer({ text: 'Half an ans', status: 'stopped' })]);
    expect(stopped).toContain('Half an ans');
    expect(stopped).toMatch(/data-testid="chat-stopped"[^>]*>Stopped</);
  });

  it('a draft is its own block with Copy and the fixed note; notices are plain lines', () => {
    const html = panel([
      asked,
      answer({
        steps: [{ code: 'draft', detail: 'terms' }],
        drafts: [{ kind: 'terms', text: '30x wagering applies.' }],
        notices: [{ kind: 'unknown_rule', detail: 'OWN-031' }, { kind: 'simple_mode' }],
      }),
    ]);
    expect(html).toMatch(/data-testid="draft" data-kind="terms"/);
    expect(html).toContain('30x wagering applies.');
    expect(html).toContain(
      'Draft text. Compliance checks the promotion&#x27;s values, not this text.',
    );
    expect(html).toContain('>Copy<');
    expect(html).toContain('OWN-031 is not one of your rules.');
    expect(html).toContain('AI answers are off. Simple answers are on.');
    expect(html.match(/data-testid="chat-notice"/g)).toHaveLength(2);
  });

  it('the turn on its way is busy, open, with a loader on the running step only, and Stop', () => {
    const live: LiveTurn = {
      ...newLive('wagering 30x', 0),
      steps: [
        { type: 'step', id: 's1', code: 'read', state: 'done' },
        { type: 'step', id: 's2', code: 'think', state: 'active' },
      ],
      text: 'Work',
      notices: [{ kind: 'limit_near', detail: 'day' }],
    };
    const html = panel([], { live, busy: true });
    expect(html).not.toContain('chat-empty');
    expect(html).toMatch(/<li data-live="assistant" aria-busy="true"/);
    // Not yet a stored message: an e2e waiting for one more reply does not count this one.
    expect(html).not.toMatch(/<li[^>]*data-role=/);
    expect(chainOf(html)).toMatch(/data-state="open"/);
    expect(html).toContain('Working…');
    expect(html).toContain('Reading the offer and competitor promotions');
    expect(html.match(/animate-spin/g)).toHaveLength(1);
    expect(html).toContain('data-testid="chat-stop"');
    expect(html).not.toContain('data-testid="send"');
    expect(html).toContain('You have used most of today&#x27;s AI answers.');
  });

  /** The markup after the message list: the input area, where the live banner shows. */
  const afterList = (html: string) => html.slice(html.indexOf('</ol>'));

  it('a stored limit notice shows under its own reply, never as a banner above the input', () => {
    const html = panel([
      asked,
      answer({ steps: [], text: 'Set.', notices: [{ kind: 'limit_reached', detail: 'day' }] }),
      { ...message('3', 'user', 'and now?'), createdAt: at(20) },
      answer({ id: '4', steps: [], text: 'Set again.', createdAt: at(22) }),
    ]);
    const list = html.slice(0, html.indexOf('</ol>'));
    expect(list).toMatch(/data-testid="chat-notice" data-kind="limit_reached"/);
    // Under the first reply, before the newer message.
    expect(list.indexOf('limit_reached')).toBeLessThan(list.indexOf('and now?'));
    expect(afterList(html)).not.toContain('chat-notice');
  });

  it('the live turn shows its limit notices above the input, not under the reply', () => {
    const live: LiveTurn = {
      ...newLive('wagering 30x', 0),
      notices: [{ kind: 'limit_near', detail: 'month' }],
    };
    const html = panel([], { live, busy: true });
    expect(html.slice(0, html.indexOf('</ol>'))).not.toContain('chat-notice');
    expect(afterList(html)).toContain('You have used most of this month&#x27;s AI answers.');
  });

  it('words each limit notice by its limit, and the mid-turn stop on its own', () => {
    const words = (notice: NonNullable<ChatMessage['notices']>[number]) =>
      panel([asked, answer({ notices: [notice] })]);
    expect(words({ kind: 'limit_near', detail: 'day' })).toContain(
      'You have used most of today&#x27;s AI answers.',
    );
    expect(words({ kind: 'limit_near', detail: 'month' })).toContain(
      'You have used most of this month&#x27;s AI answers.',
    );
    expect(words({ kind: 'limit_reached', detail: 'day' })).toContain(
      'AI answers are paused until tomorrow. Simple answers are on.',
    );
    expect(words({ kind: 'limit_reached', detail: 'month' })).toContain(
      'AI answers are paused until next month. Simple answers are on.',
    );
    const stopped = words({ kind: 'limit_stopped' });
    expect(stopped).toContain('AI answers stopped: the spending limit was reached.');
    expect(stopped).not.toContain('Simple answers are on');
  });

  it('with no turn running the input sends', () => {
    const html = panel([asked]);
    expect(html).toContain('data-testid="send"');
    expect(html).not.toContain('data-testid="chat-stop"');
  });

  it('a refused answer says so after a reload, under its empty reply', () => {
    const html = panel([
      asked,
      answer({ text: '', steps: [{ code: 'read' }], notices: [{ kind: 'refused' }] }),
    ]);
    expect(html).toMatch(/data-testid="chat-notice" data-kind="refused"/);
    expect(html).toContain('This could not be answered. Ask in another way.');
  });

  it('a drafted promotion copy is not labelled like the Copy button', () => {
    const html = panel([asked, answer({ drafts: [{ kind: 'copy', text: 'Spin more.' }] })]);
    expect(html).toContain('>Promotion copy<');
    expect(stepText('draft', 'copy')).toBe('Drafting text: promotion copy');
  });
});

describe('the screen after a turn ends (settleTurn)', () => {
  const at = (s: number) => Date.UTC(2026, 11, 1, 9, 0, s);
  const stoppedTurn: LiveTurn = { ...newLive('wagering 40x', at(0)), text: 'Saving 40x' };

  it('a stop after a saved change whose change event was lost shows the stored values', async () => {
    const g = await generated();
    const before = { ...(await screenOf(g)), messages: [message('1', 'user', 'hi')] };
    // The server saved 40x, but the stop cut the stream before the `change` frame arrived.
    const saved = await chatTurn({
      message: 'wagering 40x',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance,
      interpreter: hostile,
    });
    const stored = {
      promotion: saved.promotion,
      reasons: saved.reasons,
      report: saved.report,
      // The operator's message is stored; the stopped reply is not stored yet.
      messages: [...before.messages, message('2', 'user', 'wagering 40x')],
    };
    const screen = settleTurn(before, stored, stoppedTurn, 'stopped', at(3));
    expect(screen.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(screen.report).toBe(saved.report);
    expect(screen.reasons).toBe(saved.reasons);
    expect(screen.messages.map((m) => [m.role, m.text, m.status])).toEqual([
      ['user', 'hi', 'complete'],
      ['user', 'wagering 40x', 'complete'],
      ['assistant', 'Saving 40x', 'stopped'],
    ]);
  });

  it('a stored chat that holds the whole turn is shown as stored', async () => {
    const g = await generated();
    const before = await screenOf(g);
    const stored = {
      ...before,
      messages: [message('1', 'user', 'wagering 40x'), message('2', 'assistant', 'Done.')],
    };
    expect(settleTurn(before, stored, stoppedTurn, 'complete', at(3))).toBe(stored);
  });

  it('nothing stored yet, or not readable: the turn shows as it streamed', async () => {
    const g = await generated();
    const before = await screenOf(g);
    const kept = settleTurn(before, undefined, stoppedTurn, 'failed', at(3));
    expect(kept.promotion).toBe(before.promotion);
    expect(kept.messages.map((m) => [m.role, m.status])).toEqual([
      ['user', 'complete'],
      ['assistant', 'failed'],
    ]);
  });

  it('a turn refused before the stream adds nothing, but the stored values still show', async () => {
    const g = await generated();
    const before = await screenOf(g);
    const stored = { ...before, report: undefined };
    expect(settleTurn(before, stored, stoppedTurn, undefined, at(3))).toBe(stored);
  });

  /**
   * The chat across turns, as the workspace runs it: each end reads the stored screen and settles.
   * `server` is what the database holds; `screen` is what the operator sees.
   */
  it('a turn that broke before anything was stored, then good turns: each stored message once', async () => {
    const g = await generated();
    const start = await screenOf(g);
    let screen: Screen = {
      ...start,
      messages: [message('1', 'user', 'hi'), message('2', 'assistant', 'Hello.')],
    };
    let server: Screen = screen;

    // Turn A: the server fails before it stores the operator's message (error failed, no done).
    const a = endTurn({ kind: 'failed', message: REPLY_FAILED, started: true }, undefined);
    screen = settleTurn(screen, server, newLive('turn A', at(10)), a.keep, at(11));
    expect(screen.messages.map((m) => m.text)).toEqual(['hi', 'Hello.', 'turn A', '']);

    // Turn B succeeds: the server stores its two messages; the phantom of turn A drops out.
    server = {
      ...server,
      messages: [
        ...server.messages,
        message('3', 'user', 'turn B'),
        message('4', 'assistant', 'B.'),
      ],
    };
    const b = endTurn({ kind: 'done' }, undefined);
    screen = settleTurn(screen, server, newLive('turn B', at(20)), b.keep, at(21));
    expect(screen.messages.map((m) => m.text)).toEqual(['hi', 'Hello.', 'turn B', 'B.']);

    // Turn C succeeds too: still each stored message exactly once.
    server = {
      ...server,
      messages: [
        ...server.messages,
        message('5', 'user', 'turn C'),
        message('6', 'assistant', 'C.'),
      ],
    };
    const c = endTurn({ kind: 'done' }, undefined);
    screen = settleTurn(screen, server, newLive('turn C', at(30)), c.keep, at(31));
    expect(screen.messages.map((m) => m.id)).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  it('a phantom kept while the chat could not be read is dropped by the next read', async () => {
    const g = await generated();
    let screen: Screen = { ...(await screenOf(g)), messages: [message('1', 'user', 'hi')] };
    // Turn A broke and the read failed too: shown as it streamed.
    screen = settleTurn(screen, undefined, newLive('turn A', at(10)), 'failed', at(11));
    expect(screen.messages).toHaveLength(3);
    // Turn B is stopped: the read works, A was never stored, B's reply is not stored yet.
    const server: Screen = {
      ...screen,
      messages: [message('1', 'user', 'hi'), message('3', 'user', 'turn B')],
    };
    const b: LiveTurn = { ...newLive('turn B', at(20)), text: 'Par' };
    screen = settleTurn(screen, server, b, 'stopped', at(21));
    expect(screen.messages.map((m) => [m.text, m.status])).toEqual([
      ['hi', 'complete'],
      ['turn B', 'complete'],
      ['Par', 'stopped'],
    ]);
  });
});

describe('changedKeys: level changes (owner decision 2026-12-03)', () => {
  const promotion = {
    components: [
      {
        levels: [
          { condition: 'Deposit 1', match_percent: 100 },
          { condition: 'Deposit 2', match_percent: 120 },
          { condition: 'Deposit 3', match_percent: 150 },
        ],
      },
    ],
  } as unknown as ParsedPromotion;

  it('sets off every value of new levels, and the added level as the last one', () => {
    expect(
      changedKeys(
        {
          op: 'set_levels',
          at: 0,
          levels: [
            { condition: 'Deposit 1', values: { match_percent: 100 } },
            { condition: 'Deposit 2', values: { match_percent: 120 } },
          ],
        },
        promotion,
      ),
    ).toEqual(['0:levels.0.match_percent', '0:levels.1.match_percent']);
    expect(
      changedKeys(
        { op: 'add_level', at: 0, condition: 'Deposit 3', values: { match_percent: 150 } },
        promotion,
      ),
    ).toEqual(['0:levels.2.match_percent']);
    expect(changedKeys({ op: 'remove_level', at: 0, level: 1 }, promotion)).toEqual([]);
  });
});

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

vi.mock('../actions.ts', () => ({ sendChatAction: vi.fn(), recordDemandAction: vi.fn() }));

const { applyTurn } = await import('./turn.ts');
const { PromotionCard } = await import('./promotion-card.tsx');
const { CompliancePanel } = await import('./compliance-panel.tsx');
const { ChatPanel } = await import('./chat-panel.tsx');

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

/** Sets 40x wagering, and replies with text that reads like terms. */
const hostile: ChatInterpreter = {
  interpret: () =>
    Promise.resolve({
      intent: 'edit',
      reply: HOSTILE_REPLY,
      patch: { ops: [{ op: 'set', at: 0, field: 'wagering_requirement', value: 40 }] },
    }),
};
/** No change, and a reply that reads like terms. */
const talkative: ChatInterpreter = {
  interpret: () => Promise.resolve({ intent: 'draft', reply: HOSTILE_REPLY }),
};

const message = (id: string, role: ChatMessage['role'], text: string): ChatMessage => ({
  id,
  role,
  text,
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
  it('an edit shows the patched value and the new compliance; the reply shows only in the chat', async () => {
    const g = await generated();
    const before = await screenOf(g);
    const turn = await chatTurn({
      message: 'wagering 40x',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance,
      interpreter: hostile,
    });
    expect(turn.patch).toBeDefined();
    // What the server action returns: the promotion as stored, i.e. chatTurn's applyPatch output.
    const { screen, highlight } = applyTurn(before, {
      ok: true,
      reply: turn.reply,
      ...(turn.patch === undefined ? {} : { patch: turn.patch }),
      promotion: turn.promotion,
      reasons: turn.reasons,
      report: turn.report ?? before.report,
      messages: [message('1', 'user', 'wagering 40x'), message('2', 'assistant', turn.reply)],
    });

    expect(screen.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(JSON.stringify(screen.promotion)).not.toContain('FREE MONEY');
    expect(JSON.stringify(screen.promotion)).not.toContain('guaranteed winnings');
    expect(screen.promotion.name).toBe(g.promotion.name);

    const html = card(screen.promotion, g, new Set(highlight?.fields));
    expect(html).not.toContain('FREE MONEY');
    expect(html).toMatch(/data-field="wagering_requirement"[^>]*data-changed="true"/);
    expect(html).toContain('40x');

    expect(highlight?.rules).toEqual(['OWN-001']);
    const panel = renderToStaticMarkup(
      <CompliancePanel
        report={screen.report}
        jurisdictions={[]}
        changed={highlight?.rules ?? []}
      />,
    );
    expect(panel).toMatch(/data-rule-id="OWN-001" data-outcome="breach" data-changed="true"/);
    expect(panel).not.toContain('FREE MONEY');

    const chat = renderToStaticMarkup(<ChatPanel messages={screen.messages} onSend={() => {}} />);
    expect(chat).toContain('FREE MONEY FOREVER');
  });

  it("a turn without a patch shows what was stored, e.g. another tab's edit, with no highlight", async () => {
    const g = await generated();
    const before = await screenOf(g);
    const turn = await chatTurn({
      message: 'draft the terms',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance,
      interpreter: talkative,
    });
    expect(turn.patch).toBeUndefined();
    // Meanwhile another tab set 40x: the server reads back the stored promotion and its result.
    const stored = await chatTurn({
      message: 'wagering 40x',
      promotion: g.promotion,
      reasons: g.reasons,
      compliance,
      interpreter: hostile,
    });
    const { screen, highlight } = applyTurn(before, {
      ok: true,
      reply: turn.reply,
      promotion: stored.promotion,
      reasons: stored.reasons,
      report: stored.report,
      messages: [message('1', 'user', 'draft the terms'), message('2', 'assistant', turn.reply)],
    });
    expect(screen.promotion).toBe(stored.promotion);
    expect(screen.reasons).toBe(stored.reasons);
    expect(screen.report).toBe(stored.report);
    expect(screen.promotion.components[0]?.wagering_requirement).toBe(40);
    expect(highlight).toBeUndefined();
    expect(screen.messages).toHaveLength(2);
    // The reply is a chat message only, never the promotion's content.
    expect(card(screen.promotion, g)).not.toContain('FREE MONEY');
  });
});

describe('the chat announces replies to a screen reader', () => {
  it('the message list is a polite live region for added messages', () => {
    const html = renderToStaticMarkup(
      <ChatPanel messages={[message('1', 'user', 'hi')]} onSend={() => {}} />,
    );
    expect(html).toMatch(/<ol[^>]*data-testid="messages"[^>]*>/);
    const list = /<ol[^>]*data-testid="messages"[^>]*>/.exec(html)?.[0] ?? '';
    expect(list).toContain('aria-live="polite"');
    expect(list).toContain('aria-relevant="additions"');
  });
});

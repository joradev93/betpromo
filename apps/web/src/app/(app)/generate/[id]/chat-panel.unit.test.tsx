/**
 * The chat panel's scroll button (S10g spec §8, review of Task 10): shown when the operator has
 * scrolled up, and kept outside the message list, the live region a screen reader follows.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type * as StickToBottom from 'use-stick-to-bottom';
import type { ChatMessage } from '@/data/generation-store.ts';

// Scrolled away from the newest message: the only state in which the button renders.
vi.mock('use-stick-to-bottom', async (importOriginal) => {
  const actual = await importOriginal<typeof StickToBottom>();
  return {
    ...actual,
    useStickToBottomContext: () => ({
      isAtBottom: false,
      scrollToBottom: () => Promise.resolve(true),
    }),
  };
});

const { ChatPanel } = await import('./chat-panel.tsx');

const hi: ChatMessage = {
  id: '1',
  role: 'user',
  text: 'hi',
  status: 'complete',
  createdAt: '2026-12-01T09:00:00.000Z',
};

describe('the chat scroll button', () => {
  it('renders outside the message list, and no element around it is a live region', () => {
    const html = renderToStaticMarkup(
      <ChatPanel messages={[hi]} onSend={() => {}} onStop={() => {}} />,
    );
    const button = html.indexOf('aria-label="Show the newest message"');
    expect(button).toBeGreaterThan(-1);
    const list = /<ol[^>]*data-testid="messages"[\s\S]*<\/ol>/.exec(html);
    expect(list).not.toBeNull();
    const listEnd = (list?.index ?? 0) + (list?.[0].length ?? 0);
    expect(button).toBeGreaterThan(listEnd);
    // The conversation root is not a log: the only live region is the list.
    expect(html).not.toContain('role="log"');
    expect(html.match(/aria-live="polite"/g)).toHaveLength(1);
  });
});

describe('the chat panel height', () => {
  it('is the full column height, not a max height, so the message list scrolls inside', () => {
    // The list's scroll box is `height: 100%`; under a max height it grows with its messages and
    // the wheel scrolls the page instead (owner testing, 2026-12-02).
    const html = renderToStaticMarkup(
      <ChatPanel messages={[hi]} onSend={() => {}} onStop={() => {}} />,
    );
    const section = /<section[^>]*data-testid="chat"[^>]*>/.exec(html)?.[0] ?? '';
    expect(section).toMatch(/class="[^"]*\bh-full\b/);
    expect(section).not.toContain('max-h-');
  });
});

describe('the chat input before the page is ready', () => {
  it('cannot be typed into until the page has loaded, so no first message is lost', () => {
    // Second user test, 2026-12-02: text typed before the page was interactive was lost (a
    // controlled field is reset when the page becomes interactive, and Enter sent the bare form).
    const html = renderToStaticMarkup(
      <ChatPanel messages={[hi]} onSend={() => {}} onStop={() => {}} />,
    );
    const input = /<textarea[^>]*data-testid="chat-input"[^>]*>/.exec(html)?.[0] ?? '';
    expect(input).toContain('disabled=""');
  });
});

describe('the confirmation card (owner request 2026-12-02)', () => {
  const asks: ChatMessage = {
    id: '2',
    role: 'assistant',
    text: 'Shall I apply it?',
    steps: [{ code: 'read' }],
    notices: [{ kind: 'approval', detail: 'Set eligible games to: Slots, Pragmatic Play slots.' }],
    status: 'complete',
    createdAt: '2026-12-02T09:00:05.000Z',
  };

  it('shows the exact change with Apply and Cancel under the newest reply', () => {
    const html = renderToStaticMarkup(
      <ChatPanel messages={[hi, asks]} onSend={() => {}} onStop={() => {}} />,
    );
    const card = /<div[^>]*data-testid="approval"[\s\S]*?<\/div><\/div>/.exec(html)?.[0] ?? '';
    expect(card).toContain('Set eligible games to: Slots, Pragmatic Play slots.');
    expect(card).toMatch(/<button[^>]*data-approval="apply"[^>]*>Apply<\/button>/);
    expect(card).toMatch(/<button[^>]*data-approval="cancel"[^>]*>Cancel<\/button>/);
    expect(html).not.toContain('data-kind="approval"');
  });

  it('keeps the text but no buttons once the operator has answered', () => {
    const answered: ChatMessage = { ...hi, id: '3', text: 'Apply.' };
    const html = renderToStaticMarkup(
      <ChatPanel messages={[hi, asks, answered]} onSend={() => {}} onStop={() => {}} />,
    );
    expect(html).toContain('Set eligible games to: Slots, Pragmatic Play slots.');
    expect(html).not.toContain('data-approval=');
  });
});

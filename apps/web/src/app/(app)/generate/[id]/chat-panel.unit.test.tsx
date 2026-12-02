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

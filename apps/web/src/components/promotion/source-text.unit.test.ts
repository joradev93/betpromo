/**
 * The source text on screen leaves out the reader's image markers that carry no words
 * ("[image file: 100-deposit.webp]", "[image]"): second user test, 2026-12-02. An image with alt
 * text keeps its words. The stored raw_text is never changed (CLAUDE.md rule 3).
 */
import { describe, expect, it } from 'vitest';
import { shownText } from './source-text.tsx';

describe('shownText', () => {
  it('drops lines that are only an image file name or a bare image marker', () => {
    expect(
      shownText('Welcome bonus\n[image file: 100-deposit.webp]\nDeposit 1,000\n[image]\nEnd'),
    ).toBe('Welcome bonus\nDeposit 1,000\nEnd');
  });

  it('takes a file marker out of a line with words, and keeps an image with alt text', () => {
    expect(shownText('Prize [image file: cup.png] 500 AMD')).toBe('Prize 500 AMD');
    expect(shownText('[image: 100% up to 50,000]')).toBe('[image: 100% up to 50,000]');
  });

  it('says an email address the site hid is hidden, never "[email protected]" (third user test)', () => {
    expect(shownText('Write to [email protected] for help')).toBe(
      'Write to (email address hidden on the site) for help',
    );
  });
});

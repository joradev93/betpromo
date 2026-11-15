import { describe, expect, it } from 'vitest';
import { shortcutLabel } from './shortcut.ts';

/** The palette shortcut is ⌘K on Apple devices and Ctrl K elsewhere (design brief §6, §9). */
describe('shortcutLabel', () => {
  it.each([
    ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36', '⌘K'],
    ['Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)', '⌘K'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36', 'Ctrl K'],
    ['Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36', 'Ctrl K'],
  ])('%s → %s', (userAgent, label) => {
    expect(shortcutLabel(userAgent)).toBe(label);
  });
});

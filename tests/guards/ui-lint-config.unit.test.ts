import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT } from './source-files.ts';

/**
 * The web app is linted with the React hooks rules and Next.js's own rules, besides the
 * project's zero rule (S10a final review).
 */
describe('apps/web lint configuration', () => {
  it.each([
    'react-hooks/rules-of-hooks',
    'react-hooks/exhaustive-deps',
    '@next/next/no-html-link-for-pages',
    'betpromo/no-zero-fallback',
  ])('applies %s to web components', async (rule) => {
    const eslint = new ESLint({ cwd: REPO_ROOT });
    const config = (await eslint.calculateConfigForFile(
      'apps/web/src/components/shell/app-shell.tsx',
    )) as { rules?: Record<string, unknown> };
    const setting = config.rules?.[rule];
    const level = Array.isArray(setting) ? setting[0] : setting;
    expect([2, 'error']).toContain(level);
  });
});

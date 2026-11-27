import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import nextPlugin from '@next/eslint-plugin-next';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';
import betpromo from './eslint-rules/index.ts';

/**
 * Tests that are focused or disabled hide failures. AGENTS.md rule 3 forbids them,
 * so they are a lint error, not a warning. The guard in tests/guards also catches
 * forms this selector cannot see (for example inside template strings).
 */
const focusedOrDisabledTest = {
  selector:
    'CallExpression > MemberExpression[object.name=/^(it|test|describe|suite|bench)$/][property.name=/^(only|skip|skipIf|runIf|todo)$/]',
  message: 'Focused or disabled tests are forbidden (AGENTS.md rule 3).',
};

const focusedOrDisabledAlias = {
  selector: 'CallExpression > Identifier[name=/^(fit|fdescribe|xit|xtest|xdescribe)$/]',
  message: 'Focused or disabled tests are forbidden (AGENTS.md rule 3).',
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/.next/**',
      'coverage/**',
      'test-results/**',
      'playwright-report/**',
      'docs/**',
      'fixtures/**',
      '.idea/**',
      // Agent worktrees (full copies of this repo) and local tool settings, not this checkout's source.
      '.claude/**',
      'apps/web/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // Runs inside a web page as a bookmarklet.
    files: ['tools/capture/bookmarklet.js'],
    languageOptions: {
      sourceType: 'script',
      globals: {
        location: 'readonly',
        document: 'readonly',
        innerWidth: 'readonly',
        innerHeight: 'readonly',
        Blob: 'readonly',
        URL: 'readonly',
        setTimeout: 'readonly',
      },
    },
  },
  {
    // React hooks rules and Next.js's own rules for the web app (S10a final review).
    files: ['apps/web/**/*.{ts,tsx}'],
    ...reactHooks.configs.flat.recommended,
    plugins: { ...reactHooks.configs.flat.recommended.plugins, '@next/next': nextPlugin },
    settings: { next: { rootDir: 'apps/web/' } },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      ...nextPlugin.configs['core-web-vitals'].rules,
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    // Design brief §7a em-dash rule: a missing history never renders as a zero (S10a, S05).
    // S07: also the manifest format and the extension (a list that failed has no count, never 0).
    files: [
      'apps/web/src/**/*.{ts,tsx}',
      'packages/alert/src/**/*.ts',
      'packages/manifest/src/**/*.ts',
      'apps/extension/src/**/*.ts',
    ],
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    plugins: { betpromo },
    rules: { 'betpromo/no-zero-fallback': 'error' },
  },
  {
    files: ['**/*.test.ts', '**/*.test.tsx', '**/*.spec.ts', 'e2e/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', focusedOrDisabledTest, focusedOrDisabledAlias],
    },
  },
  prettier,
);

import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';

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
    files: ['**/*.test.ts', '**/*.test.tsx', '**/*.spec.ts', 'e2e/**/*.ts'],
    rules: {
      'no-restricted-syntax': ['error', focusedOrDisabledTest, focusedOrDisabledAlias],
    },
  },
  prettier,
);

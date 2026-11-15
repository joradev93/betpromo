import { RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import { describe, it } from 'vitest';
import { noZeroFallback } from './no-zero-fallback.ts';

/**
 * Design brief §7a "Em-dash rule (37)" and S10a: "the build fails if a numeric zero is rendered
 * in a history-derived slot". A zero fallback (`?? 0`, `|| 0`, `? x : 0`, `{0}`) is how a missing
 * history turns into a claim that nothing changed.
 */
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

tester.run('no-zero-fallback', noZeroFallback, {
  valid: [
    'const a = count ?? 1;',
    'const isFirst = i === 0;',
    'const head = arr[0];',
    'const d = n - 0 > x;',
    'const label = ok ? "yes" : "no";',
    'const el = <b>{count}</b>;',
    'const el = <div tabIndex={0} />;',
    'function f(n = 1) { return n; }',
    'const el = <span>10 spins</span>;',
  ],
  invalid: [
    { code: 'const a = count ?? 0;', errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const a = count || 0;', errors: [{ messageId: 'zeroFallback' }] },
    { code: "const a = count ?? '0';", errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const a = ok ? n : 0;', errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const a = ok ? 0 : n;', errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const el = <b>{0}</b>;', errors: [{ messageId: 'zeroFallback' }] },
    {
      code: 'function Kpi({ changes = 0 }) { return changes; }',
      errors: [{ messageId: 'zeroFallback' }],
    },
    { code: 'function f(n = 0) { return n; }', errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const { d = 0 } = props;', errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const a = ok ? n : (0 as number);', errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const a = count ?? (0 satisfies number);', errors: [{ messageId: 'zeroFallback' }] },
    { code: 'const el = <span>0</span>;', errors: [{ messageId: 'zeroFallback' }] },
  ],
});

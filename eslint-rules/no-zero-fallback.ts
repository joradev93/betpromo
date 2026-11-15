import type { Rule } from 'eslint';

/**
 * Design brief §7a "Em-dash rule" (decision 37) and S10a "the build fails if a numeric zero is
 * rendered in a history-derived slot". A zero fallback — `count ?? 0`, `count || 0`,
 * `ok ? n : 0`, a default such as `{ changes = 0 }`, or a zero rendered as content (`{0}`,
 * `<span>0</span>`) — is how a missing history becomes a claim that
 * nothing changed. Values that depend on history go through <HistoricValue>; any other zero is
 * computed, never a fallback. Attributes such as `tabIndex={0}` are not rendered content.
 */
const TS_WRAPPERS = new Set(['TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression']);

/** A literal zero (`0` or `'0'`), also behind `as`, `satisfies` or `!`. */
const isZero = (node: unknown): boolean => {
  if (typeof node !== 'object' || node === null) return false;
  const n = node as { type?: unknown; value?: unknown; expression?: unknown };
  if (typeof n.type === 'string' && TS_WRAPPERS.has(n.type)) return isZero(n.expression);
  return n.type === 'Literal' && (n.value === 0 || n.value === '0');
};

export const noZeroFallback: Rule.RuleModule = {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Forbid zero fallbacks and literal zero content in the web app (design brief §7a em-dash rule).',
    },
    messages: {
      zeroFallback:
        'A zero fallback can render a missing history as "nothing changed". Use <HistoricValue> (an em-dash when there is no history) or compute the zero explicitly.',
    },
    schema: [],
  },
  create(context) {
    const report = (node: Rule.Node): void => context.report({ node, messageId: 'zeroFallback' });
    return {
      LogicalExpression(node) {
        if ((node.operator === '??' || node.operator === '||') && isZero(node.right)) report(node);
      },
      ConditionalExpression(node) {
        if (isZero(node.consequent) || isZero(node.alternate)) report(node);
      },
      AssignmentPattern(node) {
        if (isZero(node.right)) report(node);
      },
      JSXText(node: Rule.Node) {
        const t = node as unknown as { value?: unknown };
        if (typeof t.value === 'string' && t.value.trim() === '0') report(node);
      },
      JSXExpressionContainer(node: Rule.Node) {
        const c = node as unknown as { expression?: unknown; parent?: { type?: unknown } };
        const parent = c.parent?.type;
        if (isZero(c.expression) && (parent === 'JSXElement' || parent === 'JSXFragment')) {
          report(node);
        }
      },
    };
  },
};

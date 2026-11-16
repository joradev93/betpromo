/**
 * URL templates (owner decision D5, 2026-11-16): data, never code. A placeholder is
 * `{path}` or `{path|filter|filter}`; `path` is a dot path into the item's values and the filters
 * come from a fixed list. Nothing else in a template is interpreted.
 */

export const TEMPLATE_FILTERS = ['last_segment', 'lower', 'encode'] as const;
export type TemplateFilter = (typeof TEMPLATE_FILTERS)[number];

const PLACEHOLDER = /\{([^{}]*)\}/g;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** The value at a dot path, or undefined. */
export function valueAt(values: unknown, path: string): unknown {
  let current = values;
  for (const key of path.split('.')) current = isRecord(current) ? current[key] : undefined;
  return current;
}

/** What is wrong with a template, or undefined when it is well formed. */
export function templateProblem(template: string): string | undefined {
  const outside = template.replace(PLACEHOLDER, '');
  if (outside.includes('{') || outside.includes('}')) return 'unbalanced brace in template';
  for (const match of template.matchAll(PLACEHOLDER)) {
    const [path, ...filters] = (match[1] ?? '').split('|');
    if (path === undefined || path.trim() === '') return 'empty placeholder in template';
    for (const f of filters) {
      if (!(TEMPLATE_FILTERS as readonly string[]).includes(f)) return `unknown filter "${f}"`;
    }
  }
  return undefined;
}

function applyFilter(value: string, filter: TemplateFilter): string {
  switch (filter) {
    case 'last_segment':
      return (
        value
          .split('/')
          .filter((s) => s !== '')
          .at(-1) ?? ''
      );
    case 'lower':
      return value.toLowerCase();
    case 'encode':
      return encodeURIComponent(value);
  }
}

/** The rendered text, or undefined when any placeholder has no non-empty scalar value. */
export function renderTemplate(template: string, values: unknown): string | undefined {
  let missing = false;
  const out = template.replace(PLACEHOLDER, (_whole, inner: string) => {
    const [path = '', ...filters] = inner.split('|');
    const raw = valueAt(values, path);
    if (typeof raw !== 'string' && typeof raw !== 'number') {
      missing = true;
      return '';
    }
    let text = String(raw).trim();
    for (const f of filters) text = applyFilter(text, f as TemplateFilter);
    if (text === '') missing = true;
    return text;
  });
  return missing ? undefined : out;
}

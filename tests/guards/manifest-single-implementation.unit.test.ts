import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { REPO_ROOT, sourceFiles } from './source-files.ts';

/**
 * G7 (S07): exactly one implementation of the manifest format. The extension and the worker
 * import it from @betpromo/manifest and define no schema, template or item rule of their own.
 */
const OWN_FORMAT = [
  /z\.(strictObject|object)\(\{[^}]*\b(tier|list_at|key_at|observed_count)\s*:/s,
  /\bfunction\s+(renderTemplate|extractItems|extractItemsReport|parseManifest|replayList)\b/,
  /\bconst\s+(siteManifestSchema|TIERS|TEMPLATE_FILTERS)\s*=/,
];
const IMPORTS_FORMAT = /from\s+'@betpromo\/manifest'/;

const appSources = (app: string): string[] =>
  sourceFiles().filter(
    (f) => f.startsWith(`apps/${app}/src/`) && /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f),
  );

const definesFormat = (text: string): boolean => OWN_FORMAT.some((re) => re.test(text));

describe('one implementation of the manifest format', () => {
  it('detects an own definition (the patterns are not vacuous)', () => {
    expect(definesFormat("const s = z.strictObject({ tier: z.enum(['ssr']) });")).toBe(true);
    expect(definesFormat('export function renderTemplate(t: string) {}')).toBe(true);
    expect(definesFormat('const TIERS = [] as const;')).toBe(true);
    expect(definesFormat("import { TIERS } from '@betpromo/manifest';")).toBe(false);
    expect(IMPORTS_FORMAT.test("import { replayList } from '@betpromo/manifest';")).toBe(true);
  });

  for (const app of ['extension', 'worker']) {
    it(`apps/${app} defines no format of its own and imports @betpromo/manifest`, () => {
      const files = appSources(app);
      expect(files.length).toBeGreaterThan(0);
      const texts = files.map((f) => ({ f, text: readFileSync(join(REPO_ROOT, f), 'utf8') }));
      expect(texts.filter((t) => definesFormat(t.text)).map((t) => t.f)).toEqual([]);
      expect(texts.some((t) => IMPORTS_FORMAT.test(t.text))).toBe(true);
    });
  }
});

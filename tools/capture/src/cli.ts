/**
 * Dev-only capture CLI.
 *
 *   pnpm capture bookmarklet                    print the bookmarklet URL
 *   pnpm capture import <file> [--notes "..."]  turn a downloaded bundle into a fixture
 *   pnpm capture read [fixture-id ...]          write reading.md and expected.draft.json
 *                                               (all fixtures when no id is given)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { bookmarkletUrl } from './bookmarklet.ts';
import { importBundle, metaSchema } from './bundle.ts';
import { writeReadingFiles } from './read.ts';
import { sensitiveDataWarnings } from './sensitive.ts';

const FIXTURES_ROOT = fileURLToPath(new URL('../../../fixtures', import.meta.url));

const USAGE = `usage:
  pnpm capture bookmarklet
  pnpm capture import <capture-file.json> [--notes "how the page was captured"]
  pnpm capture read [fixture-id ...]`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { notes: { type: 'string' } },
});

const [command, file] = positionals;

if (command === 'bookmarklet') {
  console.log(bookmarkletUrl());
} else if (command === 'import' && file !== undefined) {
  const dir = importBundle(file, FIXTURES_ROOT, values.notes);
  console.log(`Created ${dir}`);

  const html = readFileSync(join(dir, 'page.html'), 'utf8');
  const { url } = metaSchema.parse(JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8')));
  const warnings = sensitiveDataWarnings(html, url);
  console.log('');
  console.log(
    'Before committing: check page.html and meta.json for personal data and session tokens.',
  );
  if (warnings.length === 0) {
    console.log(
      'No obvious tokens or email addresses found. A logged-in page may still contain some.',
    );
  } else {
    console.log('Found:');
    for (const w of warnings) console.log(`  - ${w}`);
    console.log('The file was NOT changed. Scrub it by hand if needed.');
  }
  console.log('');
  console.log('Next: write expected.json there by hand (gate G1), including human_count.');
} else if (command === 'read') {
  const ids =
    positionals.length > 1
      ? positionals.slice(1)
      : readdirSync(FIXTURES_ROOT, { withFileTypes: true })
          .filter((e) => e.isDirectory() && e.name !== 'probe' && !e.name.startsWith('.'))
          .map((e) => e.name)
          .sort();
  for (const id of ids) {
    const dir = join(FIXTURES_ROOT, id);
    if (!existsSync(join(dir, 'page.html'))) {
      console.log(`${id}: skipped, no page.html`);
      continue;
    }
    const { textChars, draftCreated } = writeReadingFiles(dir);
    const draft = draftCreated ? ', expected.draft.json created' : '';
    console.log(`${id}: reading.md ${textChars} characters${draft}`);
  }
  console.log('');
  console.log('Fill in expected.draft.json by hand, then rename it to expected.json (gate G1).');
} else {
  console.error(USAGE);
  process.exit(2);
}

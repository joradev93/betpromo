/**
 * Document tools (S11).
 *
 *   pnpm documents:text <file>   the text a PDF, DOCX or TXT gives the parser, one line per text line
 *                                (L<n> <location> | <line>). Copy raw_text lines for expected.json from here.
 *                                For CSV and XLSX: the column mapping the code detects.
 *   tsx scripts/documents/cli.ts check
 *                                exit 1 unless every document fixture loads and at least one
 *                                spreadsheet fixture and one PDF fixture exist
 *   pnpm documents:live          parses every PDF fixture through the model (costs money, owner's go
 *                                only). Information only: prints numbers, never passes or fails.
 *
 * `live` needs ANTHROPIC_API_KEY (read from the git-ignored .env) and shares the S03 budget and
 * spend ledger with `pnpm parse:*`. Its only write is that ledger entry (fixtures/parser-runs/
 * spend.json), also when the run throws; it never touches fixtures/documents.
 */
import { existsSync, readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { detectFormat, previewDocument, proseText, readDocument } from '@betpromo/documents';
import { PARSER_MODEL, activeVerticals, costUsd } from '@betpromo/domain';
import type { Effort } from '@betpromo/parser';
import { anthropicClient } from '@betpromo/parser';
import { RUNS_ROOT } from '../eval/recording.ts';
import { scoreParserOutput } from '../eval/score.ts';
import { BUDGET_USD, addSpend, spentUsd } from '../eval/spend.ts';
import { loadDocumentFixtures } from './fixtures.ts';
import { checkFixtures, liveLine, parseEffort, textLines } from './report.ts';

async function text(path: string | undefined): Promise<number> {
  if (path === undefined) {
    console.error('usage: tsx scripts/documents/cli.ts text <file>');
    return 2;
  }
  const file = { bytes: new Uint8Array(readFileSync(path)), filename: basename(path) };
  const detected = detectFormat(file);
  if (!detected.ok) {
    console.error(detected.reason);
    return 1;
  }
  if (detected.format === 'csv' || detected.format === 'xlsx') {
    console.log('Spreadsheets are read by code, not by text. The column mapping it detects:');
    const preview = await previewDocument(file);
    if (preview.status === 'failed') {
      console.error(preview.reason);
      return 1;
    }
    for (const sheet of preview.sheets) {
      console.log(`sheet ${sheet.sheet ?? '(only sheet)'}, header row ${sheet.headerRow ?? '-'}`);
      if (sheet.problem !== undefined) console.log(`  problem: ${sheet.problem}`);
      for (const c of sheet.columns) {
        const t = c.target;
        const target =
          t === undefined ? '(not mapped)' : 'field' in t ? `${t.kind}.${t.field}` : t.kind;
        console.log(`  column ${c.index}: ${c.header} -> ${target}`);
      }
    }
    return 0;
  }
  const prose = await proseText(detected.format, file.bytes);
  if (!prose.ok) {
    console.error(prose.reason);
    return 1;
  }
  if (prose.pagesWithoutText.length > 0) {
    console.log(`pages without text: ${prose.pagesWithoutText.join(', ')}`);
  }
  for (const line of textLines(prose.doc)) console.log(line);
  return 0;
}

async function check(): Promise<number> {
  const result = checkFixtures(await loadDocumentFixtures());
  for (const line of result.lines) console.error(line);
  if (result.ok) console.log('document fixtures: ok');
  return result.ok ? 0 : 1;
}

async function live(effort: Effort): Promise<number> {
  const env = fileURLToPath(new URL('../../.env', import.meta.url));
  if (existsSync(env)) process.loadEnvFile(env);
  if ((process.env['ANTHROPIC_API_KEY'] ?? '') === '') {
    console.error('ANTHROPIC_API_KEY is not set. Put it in .env (see .env.example).');
    return 2;
  }
  const spent = spentUsd(RUNS_ROOT);
  if (spent >= BUDGET_USD) {
    console.error(
      `S03 budget reached: $${spent.toFixed(2)} of $${BUDGET_USD}. Ask the owner first.`,
    );
    return 3;
  }
  const { fixtures, problems } = await loadDocumentFixtures();
  if (problems.length > 0) {
    console.error(`fixture problems: ${problems.map((p) => p.id).join(', ')}`);
    return 1;
  }
  const pdfs = fixtures.filter((f) => f.format === 'pdf');
  console.log(
    `document live run, ${PARSER_MODEL}, effort ${effort}, ${pdfs.length} PDF fixtures; spent so far $${spent.toFixed(2)} of $${BUDGET_USD}. Information only.`,
  );

  const client = anthropicClient({ effort, model: PARSER_MODEL });
  let total = 0;
  try {
    for (const f of pdfs) {
      const verticals = activeVerticals(f.meta.products);
      const result = await readDocument(f.file, {
        verticals,
        capturedAt: f.meta.captured_at,
        client,
      });
      const usage = result.report?.parse?.usage ?? [];
      const cost = usage.reduce((sum, u) => sum + costUsd(PARSER_MODEL, u, false), 0);
      total += cost;
      const humanCount = f.expected.human_count;
      if (result.status === 'failed') {
        console.log(liveLine({ id: f.id, humanCount, failed: result.reason, costUsd: cost }));
        continue;
      }
      // The score needs the text the model saw. `readDocument` extracts it internally and does not
      // return it, and the library API stays as it is, so it is extracted here once, and only for
      // a PDF that was read.
      const prose = await proseText('pdf', f.file.bytes);
      if (!prose.ok) {
        const failed = 'the PDF text cannot be read';
        console.log(liveLine({ id: f.id, humanCount, failed, costUsd: cost }));
        continue;
      }
      const promotions = result.promotions.map((p) => p.promotion);
      const score = scoreParserOutput(
        f.expected.promotions,
        promotions,
        f.id,
        prose.doc.text,
        verticals,
      );
      console.log(
        liveLine({ id: f.id, humanCount, found: promotions.length, costUsd: cost, score }),
      );
    }
  } finally {
    // Money spent before a throw is still spent: the ledger is written on every exit.
    addSpend(RUNS_ROOT, { run: `documents live ${effort} ${PARSER_MODEL}`, usd: total });
  }
  console.log(
    `run cost $${total.toFixed(4)}; phase total $${(spent + total).toFixed(4)} of $${BUDGET_USD}`,
  );
  return 0;
}

const [command, arg] = process.argv.slice(2);
const effortFlag = process.argv.indexOf('--effort');
const effort = parseEffort(effortFlag === -1 ? undefined : (process.argv[effortFlag + 1] ?? ''));

if (command === 'text') process.exitCode = await text(arg);
else if (command === 'check') process.exitCode = await check();
else if (command === 'live') {
  if (effort.ok) process.exitCode = await live(effort.effort);
  else {
    console.error(effort.message);
    process.exitCode = 2;
  }
} else {
  console.error(
    'usage: tsx scripts/documents/cli.ts text <file> | check | live [--effort low|medium|high]',
  );
  process.exitCode = 2;
}

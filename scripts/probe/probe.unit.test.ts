import { describe, expect, it } from 'vitest';
import type { ProbeRequest, RefetchResult } from './refetch.ts';
import { matchResponse } from './refetch.ts';
import { checkProbe, parseVerdicts } from './verdicts.ts';

const table = (rows: string[], headline: string): string =>
  [
    '# Cascade probe — verdicts',
    '',
    '## Targets',
    '',
    '| Site | Level | Verdict | Endpoint / notes | Measured |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    '## Headline number',
    '',
    `**Share of \`list\` pages fetchable server-side without a browser: ${headline}**`,
  ].join('\n');

const ROWS = [
  '| a.com | list | `endpoint` | GET api | 2026-11-14 |',
  '| a.com | item | `ssr` | html | 2026-11-14 |',
  '| b.com | list | `browser` | 403 | 2026-11-14 |',
];

const request = (site: string, level: 'list' | 'item'): ProbeRequest => ({
  site,
  level,
  method: 'GET',
  url: `https://${site}/${level}`,
  expect: { type: 'text', contains: ['Promo'] },
});

const passed = (r: ProbeRequest): RefetchResult => ({
  site: r.site,
  level: r.level,
  method: r.method,
  url: r.url,
  ok: true,
  status: 200,
  detail: 'ok',
});

const REQUESTS = [request('a.com', 'list'), request('a.com', 'item')];
const REPORT = { ranAt: '2026-11-14T12:00:00Z', results: REQUESTS.map(passed) };

describe('parseVerdicts', () => {
  it('reads every row and the headline', () => {
    const v = parseVerdicts(table(ROWS, '1 of 2 = 50%'));
    expect(v.rows).toEqual([
      { site: 'a.com', level: 'list', verdict: 'endpoint', measured: '2026-11-14' },
      { site: 'a.com', level: 'item', verdict: 'ssr', measured: '2026-11-14' },
      { site: 'b.com', level: 'list', verdict: 'browser', measured: '2026-11-14' },
    ]);
    expect(v.headline).toBe('1 of 2 = 50%');
  });

  it('fails loudly when the targets table is missing', () => {
    expect(() => parseVerdicts('# nothing here')).toThrow(/Targets/);
  });
});

describe('checkProbe', () => {
  const check = (md: string, requests = REQUESTS, report: unknown = REPORT) =>
    checkProbe(parseVerdicts(md), requests, report);

  it('passes a complete, consistent probe', () => {
    expect(check(table(ROWS, '1 of 2 = 50%'))).toEqual([]);
  });

  it('rejects a verdict that is still ?', () => {
    const rows = [...ROWS, '| c.com | list | `?` | | |'];
    expect(check(table(rows, '1 of 3 = 33%')).join('\n')).toMatch(/c\.com list.*not measured/);
  });

  it('rejects a headline that is not a number', () => {
    expect(check(table(ROWS, '— (not yet measured)')).join('\n')).toMatch(/headline/);
  });

  it('rejects a headline that disagrees with the table', () => {
    expect(check(table(ROWS, '2 of 2 = 100%')).join('\n')).toMatch(/1 of 2/);
  });

  it('rejects a measured verdict without a date', () => {
    const rows = ['| a.com | list | `endpoint` | GET api | |', ...ROWS.slice(1)];
    expect(check(table(rows, '1 of 2 = 50%')).join('\n')).toMatch(/a\.com list.*date/);
  });

  it('rejects an ssr or endpoint verdict with no re-fetch request', () => {
    expect(check(table(ROWS, '1 of 2 = 50%'), [REQUESTS[0] as ProbeRequest]).join('\n')).toMatch(
      /a\.com item.*no request/,
    );
  });

  it('rejects a request for a row that is not ssr or endpoint', () => {
    const extra = [...REQUESTS, request('b.com', 'list')];
    expect(check(table(ROWS, '1 of 2 = 50%'), extra).join('\n')).toMatch(/b\.com list.*browser/);
  });

  it('rejects a missing report', () => {
    const md = table(ROWS, '1 of 2 = 50%');
    expect(checkProbe(parseVerdicts(md), REQUESTS, undefined).join('\n')).toMatch(/verify:s02/);
  });

  it('rejects a report where a re-fetch failed', () => {
    const report = { ...REPORT, results: [{ ...passed(REQUESTS[0] as ProbeRequest), ok: false }] };
    expect(check(table(ROWS, '1 of 2 = 50%'), REQUESTS, report).join('\n')).toMatch(
      /a\.com list.*failed/,
    );
  });

  it('rejects a report made for a different request than the current list', () => {
    const report = {
      ...REPORT,
      results: [{ ...passed(REQUESTS[0] as ProbeRequest), url: 'https://old' }, REPORT.results[1]],
    };
    expect(check(table(ROWS, '1 of 2 = 50%'), REQUESTS, report).join('\n')).toMatch(
      /a\.com list.*re-run/,
    );
  });
});

describe('matchResponse', () => {
  it('passes text that contains every marker', () => {
    expect(matchResponse({ type: 'text', contains: ['A', 'B'] }, 200, 'xx A yy B')).toEqual({
      ok: true,
      detail: 'all 2 markers found',
    });
  });

  it('fails text with a missing marker, naming it', () => {
    const r = matchResponse({ type: 'text', contains: ['A', 'Zed'] }, 200, 'xx A');
    expect(r.ok).toBe(false);
    expect(r.detail).toMatch(/Zed/);
  });

  it('fails any non-200 status', () => {
    const r = matchResponse({ type: 'text', contains: ['A'] }, 403, 'A');
    expect(r).toEqual({ ok: false, detail: 'HTTP 403' });
  });

  it('passes JSON with enough items that each have the field', () => {
    const body = JSON.stringify({ data: { data: [{ title: 'x' }, { title: 'y' }] } });
    const r = matchResponse(
      { type: 'json', listAt: 'data.data', minItems: 2, itemHas: 'title' },
      200,
      body,
    );
    expect(r).toEqual({ ok: true, detail: '2 items with title' });
  });

  it('reads a single object when listAt points at one', () => {
    const body = JSON.stringify({ data: { title: 'x' } });
    const r = matchResponse(
      { type: 'json', listAt: 'data', minItems: 1, itemHas: 'title' },
      200,
      body,
    );
    expect(r.ok).toBe(true);
  });

  it('fails JSON with too few items, or items without the field, or no JSON at all', () => {
    const spec = { type: 'json', listAt: 'list', minItems: 1, itemHas: 'title' } as const;
    expect(matchResponse(spec, 200, JSON.stringify({ list: [] })).ok).toBe(false);
    expect(matchResponse(spec, 200, JSON.stringify({ list: [{ name: 'x' }] })).ok).toBe(false);
    expect(matchResponse(spec, 200, '<html>Just a moment</html>').ok).toBe(false);
  });
});

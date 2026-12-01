/**
 * The S10f e2e worker's own parts (serve-fake.ts): the scripted model never answers while its gate
 * is closed, answers with usage and the scan model, and the worker refuses every database but the
 * e2e scan database. No network, no database.
 */
import { SCAN_PARSER_MODEL } from '@betpromo/domain';
import type { ModelRequest } from '@betpromo/parser';
import { describe, expect, it } from 'vitest';
import { FAKE_USAGE, assertScanDatabase, fakeModel, modelGate } from './serve-fake.ts';

const page = (heading: string): ModelRequest => ({
  system: 'extract',
  user: `1| # ${heading}\n2| ${heading}: full terms on this page.`,
  schema: {},
  maxTokens: 1000,
});

/** Lets every settled promise run its callbacks. */
const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));

describe('fakeModel', () => {
  it('answers one casino promotion named after the page heading, with usage and the scan model', async () => {
    const reply = await fakeModel(modelGate()).complete(page('Casino Cashback'));
    expect(reply.ok).toBe(true);
    if (!reply.ok) return;
    expect(reply.model).toBe(SCAN_PARSER_MODEL);
    expect(reply.usage).toEqual(FAKE_USAGE);
    const body = JSON.parse(reply.text) as {
      promotions: { name: string; components: { vertical: string }[] }[];
    };
    expect(body.promotions.map((p) => [p.name, p.components.map((c) => c.vertical)])).toEqual([
      ['Casino Cashback', ['casino']],
    ]);
  });

  it('holds every call while the gate is closed and answers them all when it opens', async () => {
    const gate = modelGate();
    gate.close();
    const model = fakeModel(gate);
    let answered = 0;
    const calls = [model.complete(page('A')), model.complete(page('B'))].map((p) =>
      p.then(() => {
        answered += 1;
      }),
    );
    await flush();
    expect(answered).toBe(0);
    expect(model.stats()).toEqual({ calls: 2, waiting: 2 });

    gate.open();
    await Promise.all(calls);
    expect(answered).toBe(2);
    expect(model.stats()).toEqual({ calls: 2, waiting: 0 });
  });

  it('an open gate lets a call through at once; closing it again holds the next one', async () => {
    const gate = modelGate();
    const model = fakeModel(gate);
    await model.complete(page('A'));
    gate.close();
    let done = false;
    const next = model.complete(page('B')).then(() => {
      done = true;
    });
    await flush();
    expect(done).toBe(false);
    gate.open();
    await next;
    expect(done).toBe(true);
  });
});

describe('assertScanDatabase', () => {
  it('accepts only the e2e scan database', () => {
    expect(() =>
      assertScanDatabase('postgres://betpromo:betpromo@localhost:5433/betpromo_e2e_scan'),
    ).not.toThrow();
  });

  it('refuses the dev database and every other one, so it never runs a real run', () => {
    for (const url of [
      'postgres://betpromo:betpromo@localhost:5433/betpromo',
      'postgres://betpromo:betpromo@localhost:5433/betpromo_e2e',
      'postgres://betpromo:betpromo@localhost:5433/betpromo_e2e_scan_other',
      'not a url',
    ]) {
      expect(() => assertScanDatabase(url), url).toThrow(/betpromo_e2e_scan/);
    }
  });
});

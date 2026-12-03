import type { ModelClient, ModelReply, ModelRequest, Usage } from '@betpromo/parser';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { debugEntry, parseDebugRecorder, summarisePass, writeParseDebug } from './parse-debug.ts';

const usage: Usage = { input_tokens: 1, output_tokens: 1 };

const answer = (value: string) => ({ value, evidence: 'quoted' });
const component = (earned_when: string) => ({
  vertical: 'casino',
  attaches_to: answer('play'),
  earned_when: answer(earned_when),
  effect: answer('reward'),
  reward_form: answer('cash'),
  fields: '{}',
});
const reply = (earned_when: string): ModelReply => ({
  ok: true,
  text: JSON.stringify({
    promotions: [
      {
        name: 'Ultra Wheel',
        raw_lines: [],
        promotion_fields: '{}',
        components: [component(earned_when)],
      },
    ],
  }),
  stopReason: 'end_turn',
  usage,
});
const request = (pass?: number): ModelRequest => ({
  system: 'system prompt',
  user: '1 page text',
  schema: {},
  maxTokens: 100,
  ...(pass === undefined ? {} : { pass }),
});

/** Answers by pass: pass 1 reads a wheel, pass 2 a loyalty level. */
const scripted: ModelClient = {
  complete: (req) => Promise.resolve(reply(req.pass === 2 ? 'level' : 'random_pick')),
};

describe('parse debug log', () => {
  it('records the calls of one page between resets', async () => {
    const recorder = parseDebugRecorder();
    const client = recorder.wrap(scripted);
    await client.complete(request());
    recorder.reset();
    await Promise.all([client.complete(request()), client.complete(request(2))]);
    expect(recorder.calls().map((c) => c.pass)).toEqual([1, 2]);
  });

  it('records a call that threw, and rethrows', async () => {
    const recorder = parseDebugRecorder();
    const client = recorder.wrap({ complete: () => Promise.reject(new Error('stopped')) });
    await expect(client.complete(request())).rejects.toThrow('stopped');
    expect(recorder.calls()).toEqual([{ pass: 1, request: request(), thrown: 'stopped' }]);
  });

  it('summarises the row each pass gave, so the disagreement is visible at once', async () => {
    const recorder = parseDebugRecorder();
    const client = recorder.wrap(scripted);
    await Promise.all([client.complete(request()), client.complete(request(2))]);
    const calls = recorder.calls();
    expect(summarisePass(1, calls).promotions?.[0]?.components[0]?.row).toBe(
      'instant_random_reward',
    );
    expect(summarisePass(2, calls).promotions?.[0]?.components[0]?.row).toBe('loyalty');
  });

  it('marks an answer it cannot read instead of failing', () => {
    const cut: ModelReply = { ok: true, text: '{"promotions": [', stopReason: 'max_tokens', usage };
    expect(summarisePass(1, [{ pass: 1, request: request(), reply: cut }])).toEqual({
      pass: 1,
      unreadable: 'not JSON (stop reason max_tokens)',
    });
    expect(summarisePass(2, [])).toEqual({ pass: 2, unreadable: 'no call' });
  });

  it('writes one JSON file per page under the run folder', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'parse-debug-'));
    try {
      const recorder = parseDebugRecorder();
      const client = recorder.wrap(scripted);
      await Promise.all([client.complete(request()), client.complete(request(2))]);
      const entry = debugEntry(
        {
          runId: 6,
          itemKey: 'competitor:c-1',
          index: 1,
          name: 'Ultra Wheel',
          failure: 'not_sure',
          detail: 'https://example.test/1: the two readings disagreed on Ultra Wheel',
        },
        recorder.calls(),
        new Date('2026-12-03T15:10:03.000Z'),
      );
      const path = await writeParseDebug(dir, entry);
      expect(path).toBe(join(dir, 'manual-6', '001-competitor_c-1.json'));
      const written = JSON.parse(await readFile(path, 'utf8')) as typeof entry;
      expect(written.summary.map((s) => s.promotions?.[0]?.components[0]?.row)).toEqual([
        'instant_random_reward',
        'loyalty',
      ]);
      expect(written.prompt).toEqual({ system: 'system prompt', user: '1 page text' });
      expect(written.calls).toHaveLength(2);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

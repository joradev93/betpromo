import { MODELS, PARSER_MODEL, activeVerticals } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { batchParams, buildParams, errorReply, toReply } from './anthropic.ts';
import { extractPromotions } from './extract.ts';
import type { ModelReply, ModelRequest } from './model-client.ts';
import { batchingClient } from './model-client.ts';

const req: ModelRequest = {
  system: 'SYSTEM',
  user: 'USER',
  schema: { type: 'object' },
  maxTokens: 64_000,
};

describe('buildParams', () => {
  const params = buildParams(req, { effort: 'medium' });

  it('uses the parser model and the request limits', () => {
    expect(params.model).toBe(PARSER_MODEL);
    expect(params.max_tokens).toBe(64_000);
  });

  it('uses another catalogue model when one is chosen (design D2: compare with Opus)', () => {
    expect(buildParams(req, { effort: 'medium', model: MODELS.opus }).model).toBe(MODELS.opus);
  });

  it('caches the instructions and sends the page as the user message', () => {
    expect(params.system).toEqual([
      { type: 'text', text: 'SYSTEM', cache_control: { type: 'ephemeral' } },
    ]);
    expect(params.messages).toEqual([{ role: 'user', content: 'USER' }]);
  });

  it('asks for the effort and the JSON schema', () => {
    expect(params.output_config).toEqual({
      effort: 'medium',
      format: { type: 'json_schema', schema: { type: 'object' } },
    });
  });

  it('sends no sampling parameters', () => {
    expect(params).not.toHaveProperty('temperature');
    expect(params).not.toHaveProperty('top_p');
  });
});

describe('batchParams', () => {
  it('wraps the same params under a custom id, without fallbacks or streaming', () => {
    const item = batchParams('fx-1', req, { effort: 'low' });
    expect(item.custom_id).toBe('fx-1');
    expect(item.params).toEqual(buildParams(req, { effort: 'low' }));
    expect(item.params).not.toHaveProperty('fallbacks');
    expect(item.params).not.toHaveProperty('stream');
  });
});

describe('batchingClient', () => {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const answer = (name: string): ModelReply => ({
    ok: true,
    stopReason: 'end_turn',
    usage,
    text: JSON.stringify({
      promotions: [{ name, raw_text: name, components: [{ vertical: 'sports', logic: {} }] }],
    }),
  });

  it('sends the first requests of all pages as one batch and repairs as a second', async () => {
    const batches: string[][] = [];
    let call = 0;
    const client = batchingClient((items) => {
      batches.push(items.map((i) => i.id));
      call += 1;
      return Promise.resolve(
        new Map(
          items.map((i) => {
            // Page B's first answer is not on the page, so it needs one repair.
            const bad = call === 1 && i.req.user.includes('Promo B');
            return [
              i.id,
              answer(bad ? 'Invented' : i.req.user.includes('Promo A') ? 'Promo A' : 'Promo B'),
            ];
          }),
        ),
      );
    });
    const verticals = activeVerticals(['sports_betting']);
    const page = (name: string) => ({
      text: `# ${name}`,
      url: 'https://x.test',
      capturedAt: '2026-11-14',
    });

    const [a, b] = await Promise.all([
      extractPromotions(page('Promo A'), { client, verticals }),
      extractPromotions(page('Promo B'), { client, verticals }),
    ]);

    expect(batches.map((ids) => ids.length)).toEqual([2, 1]);
    expect(a.promotions.map((p) => p.name)).toEqual(['Promo A']);
    expect(b.promotions.map((p) => p.name)).toEqual(['Promo B']);
    expect(b.report.repairs).toBe(1);
  });

  it('turns a batch failure into failed replies, without throwing', async () => {
    const client = batchingClient(() => Promise.reject(new Error('batch expired')));
    const reply = await client.complete(req);
    expect(reply).toEqual({ ok: false, error: 'batch failed: batch expired' });
  });
});

describe('toReply', () => {
  it('toReply carries the answering model', () => {
    const reply = toReply({
      model: MODELS.sonnet,
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: '{}' }],
      usage: { input_tokens: 1, output_tokens: 1 },
    });
    expect(reply).toMatchObject({ ok: true, model: MODELS.sonnet });
  });
});

describe('errorReply', () => {
  it('errorReply keeps status and API error type', () => {
    const error = Anthropic.APIError.generate(
      400,
      { type: 'error', error: { type: 'invalid_request_error', message: 'bad input' } },
      'bad input',
      new Headers(),
    );
    const reply = errorReply(error);
    expect(reply).toMatchObject({ ok: false, status: 400, errorType: 'invalid_request_error' });
    expect(reply.ok === false && reply.error).toMatch(/^HTTP 400: /);
  });

  it('leaves status and type off for a plain error', () => {
    const reply = errorReply(new Error('boom'));
    expect(reply).toEqual({ ok: false, error: 'boom' });
  });
});

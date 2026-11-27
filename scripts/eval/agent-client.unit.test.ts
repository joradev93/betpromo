import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PendingRequest, fileClient, requestKey, schemaErrors } from './agent-client.ts';

const SCHEMA = {
  type: 'object',
  properties: {
    promotions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          kind: { type: 'string', enum: ['a', 'b'] },
          at: { type: 'integer' },
        },
        required: ['name', 'kind', 'at'],
        additionalProperties: false,
      },
    },
  },
  required: ['promotions'],
  additionalProperties: false,
};
const REQ = { system: 'You extract.', user: 'Page text', schema: SCHEMA, maxTokens: 64_000 };

describe('requestKey', () => {
  it('is the same for the same request and differs when any part differs', () => {
    expect(requestKey(REQ)).toBe(requestKey({ ...REQ }));
    expect(requestKey(REQ)).not.toBe(requestKey({ ...REQ, user: 'Other page' }));
    expect(requestKey(REQ)).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('schemaErrors', () => {
  it('accepts a value that follows the schema', () => {
    expect(schemaErrors({ promotions: [{ name: 'X', kind: 'a', at: 3 }] }, SCHEMA)).toEqual([]);
  });

  it.each([
    ['a missing property', { promotions: [{ name: 'X', kind: 'a' }] }, /at.*required/],
    [
      'an extra property',
      { promotions: [{ name: 'X', kind: 'a', at: 1, y: 1 }] },
      /y.*not allowed/,
    ],
    ['a value outside the enum', { promotions: [{ name: 'X', kind: 'c', at: 1 }] }, /kind.*one of/],
    [
      'a number that is not whole',
      { promotions: [{ name: 'X', kind: 'a', at: 1.5 }] },
      /at.*integer/,
    ],
    ['a wrong type', { promotions: {} }, /promotions.*array/],
  ])('reports %s with its path', (_label, value, message) => {
    expect(schemaErrors(value, SCHEMA).join(' ')).toMatch(message);
  });
});

describe('requestKey', () => {
  it('keeps the key of the first pass and gives a later pass its own key', () => {
    expect(requestKey({ ...REQ, pass: 1 })).toBe(requestKey(REQ));
    expect(requestKey({ ...REQ, pass: 2 })).not.toBe(requestKey(REQ));
  });
});

describe('fileClient', () => {
  const dirs = () => {
    const root = mkdtempSync(join(tmpdir(), 'agent-run-'));
    return { requests: join(root, 'requests'), replies: join(root, 'replies') };
  };

  it('writes the request for an agent and stops the page until a reply exists', async () => {
    const d = dirs();
    const client = fileClient(d);
    await expect(client.complete(REQ)).rejects.toBeInstanceOf(PendingRequest);
    const file = readFileSync(join(d.requests, `${requestKey(REQ)}.md`), 'utf8');
    expect(file).toContain('You extract.');
    expect(file).toContain('Page text');
    expect(file).toContain('"promotions"');
    expect(file).toContain(join(d.replies, `${requestKey(REQ)}.json`));
  });

  it("returns the agent's reply as a model reply, with no usage cost", async () => {
    const d = dirs();
    const client = fileClient(d);
    await client.complete(REQ).catch(() => undefined);
    const text = JSON.stringify({ promotions: [{ name: 'X', kind: 'a', at: 1 }] });
    writeFileSync(join(d.replies, `${requestKey(REQ)}.json`), text);
    expect(await client.complete(REQ)).toEqual({
      ok: true,
      text,
      stopReason: 'end_turn',
      usage: { input_tokens: 0, output_tokens: 0 },
    });
  });

  it('sets aside a reply that does not follow the schema, with the errors, and asks again', async () => {
    const d = dirs();
    const client = fileClient(d);
    await client.complete(REQ).catch(() => undefined);
    const key = requestKey(REQ);
    writeFileSync(join(d.replies, `${key}.json`), '{"promotions": [{"name": "X"}]}');
    await expect(client.complete(REQ)).rejects.toBeInstanceOf(PendingRequest);
    expect(existsSync(join(d.replies, `${key}.json`))).toBe(false);
    expect(readFileSync(join(d.replies, `${key}.invalid.txt`), 'utf8')).toMatch(/required/);
  });
});

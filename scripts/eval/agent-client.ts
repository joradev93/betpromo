/**
 * A ModelClient answered by Claude Code subagents instead of the API (owner, 2026-11-15: no API
 * balance). The parser runs unchanged — gate, repair request, salvage, chunking — and only the
 * model call goes through files: each request is written as a self-contained file, a fresh
 * subagent reads it and writes its JSON answer next to it, and the next pass of the driver
 * (agent-cli.ts) reads the answer as the model's reply.
 *
 * This is a proxy of the API run, not the S03 acceptance: the model is a subagent with its own
 * harness prompt, no structured outputs (a reply is checked against the response schema here,
 * and set aside when it does not follow it) and adaptive thinking.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ModelClient, ModelReply, ModelRequest } from '@betpromo/parser';

/** Thrown when a request has no answer yet: the page is finished on a later pass. */
export class PendingRequest extends Error {
  constructor(readonly key: string) {
    super(`waiting for an agent answer to request ${key}`);
  }
}

export interface ExchangeDirs {
  readonly requests: string;
  readonly replies: string;
}

/** A short id of the exact request (system, user message, schema and, after the first, the pass). */
export function requestKey(req: ModelRequest): string {
  return createHash('sha256')
    .update(
      [req.system, JSON.stringify(req.schema), req.user]
        // A later pass is its own request; the first pass keeps the key it always had.
        .concat((req.pass ?? 1) > 1 ? [`pass ${req.pass}`] : [])
        .join('\n\u0000\n'),
    )
    .digest('hex')
    .slice(0, 16);
}

type Json = Readonly<Record<string, unknown>>;
const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Where a value breaks the response schema — the subset structured outputs use here: object
 * (properties, required, additionalProperties false), array (items), string, integer, number,
 * boolean, enum. An empty list means the value follows it.
 */
export function schemaErrors(value: unknown, schema: Json, path = '$'): string[] {
  const enumValues = schema['enum'];
  if (Array.isArray(enumValues) && !enumValues.includes(value)) {
    return [`${path} must be one of ${enumValues.map((v) => JSON.stringify(v)).join(', ')}`];
  }
  switch (schema['type']) {
    case 'object': {
      if (!isRecord(value)) return [`${path} must be an object`];
      const props = (schema['properties'] ?? {}) as Record<string, Json>;
      const errors: string[] = [];
      for (const key of (schema['required'] ?? []) as string[]) {
        if (!(key in value)) errors.push(`${path}.${key} is required`);
      }
      for (const [key, v] of Object.entries(value)) {
        const sub = props[key];
        if (sub === undefined) {
          if (schema['additionalProperties'] === false)
            errors.push(`${path}.${key} is not allowed`);
        } else errors.push(...schemaErrors(v, sub, `${path}.${key}`));
      }
      return errors;
    }
    case 'array':
      if (!Array.isArray(value)) return [`${path} must be an array`];
      return value.flatMap((v, i) => schemaErrors(v, schema['items'] as Json, `${path}[${i}]`));
    case 'string':
      return typeof value === 'string' ? [] : [`${path} must be a string`];
    case 'integer':
      return Number.isInteger(value) ? [] : [`${path} must be an integer`];
    case 'number':
      return typeof value === 'number' ? [] : [`${path} must be a number`];
    case 'boolean':
      return typeof value === 'boolean' ? [] : [`${path} must be a boolean`];
    default:
      return [];
  }
}

/** The request as one self-contained file a subagent can answer without anything else. */
function requestFile(req: ModelRequest, replyPath: string): string {
  return [
    '# Model request',
    '',
    'You are the model in this request. Follow the system instructions, read the user message,',
    'and answer with one JSON value that follows the response schema exactly.',
    '',
    `Write the answer, and nothing else, to: ${replyPath}`,
    '',
    '## System instructions',
    '',
    req.system,
    '',
    '## Response schema (JSON Schema)',
    '',
    '```json',
    JSON.stringify(req.schema, null, 2),
    '```',
    '',
    '## User message',
    '',
    req.user,
    '',
    '## End of request',
    '',
  ].join('\n');
}

export function fileClient(dirs: ExchangeDirs): ModelClient {
  mkdirSync(dirs.requests, { recursive: true });
  mkdirSync(dirs.replies, { recursive: true });
  return {
    complete(req): Promise<ModelReply> {
      const key = requestKey(req);
      const replyPath = join(dirs.replies, `${key}.json`);
      if (existsSync(replyPath)) {
        const text = readFileSync(replyPath, 'utf8').trim();
        let errors: string[];
        try {
          errors = schemaErrors(JSON.parse(text), req.schema);
        } catch (error) {
          errors = [`not valid JSON: ${(error as Error).message}`];
        }
        if (errors.length === 0) {
          return Promise.resolve({
            ok: true,
            text,
            stopReason: 'end_turn',
            usage: { input_tokens: 0, output_tokens: 0 },
          });
        }
        // Structured outputs would never return this: set it aside and ask an agent again.
        renameSync(replyPath, join(dirs.replies, `${key}.invalid.json`));
        writeFileSync(join(dirs.replies, `${key}.invalid.txt`), `${errors.join('\n')}\n`);
      }
      const requestPath = join(dirs.requests, `${key}.md`);
      if (!existsSync(requestPath)) writeFileSync(requestPath, requestFile(req, replyPath));
      return Promise.reject(new PendingRequest(key));
    },
  };
}

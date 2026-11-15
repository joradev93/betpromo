import { LOGIC_QUESTIONS, VERTICALS } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { outputJsonSchema } from './output-schema.ts';

type Node = Record<string, unknown>;
const isNode = (v: unknown): v is Node => typeof v === 'object' && v !== null && !Array.isArray(v);

function walk(node: unknown, visit: (n: Node) => void): void {
  if (Array.isArray(node)) return node.forEach((n) => walk(n, visit));
  if (!isNode(node)) return;
  visit(node);
  for (const v of Object.values(node)) walk(v, visit);
}

const promotionNode = (schema: Node): Node =>
  ((schema['properties'] as Node)['promotions'] as Node)['items'] as Node;
const componentNode = (schema: Node): Node =>
  ((promotionNode(schema)['properties'] as Node)['components'] as Node)['items'] as Node;

describe('outputJsonSchema', () => {
  const schema = outputJsonSchema();

  it('has no optional parameter anywhere (structured outputs allow at most 24)', () => {
    walk(schema, (n) => {
      if (n['type'] === 'object') {
        expect(n['required']).toEqual(Object.keys(n['properties'] as Node));
        expect(n['additionalProperties']).toBe(false);
      }
    });
  });

  it('carries promotion fields as JSON text and asks the four questions per component', () => {
    expect(Object.keys(promotionNode(schema)['properties'] as Node)).toEqual([
      'name',
      'raw_lines',
      'promotion_fields',
      'components',
    ]);
    expect(Object.keys(componentNode(schema)['properties'] as Node)).toEqual([
      'vertical',
      'attaches_to',
      'earned_when',
      'effect',
      'reward_form',
      'fields',
    ]);
  });

  it('asks for raw_lines as whole-number line ranges, never for the text itself', () => {
    const rawLines = (promotionNode(schema)['properties'] as Node)['raw_lines'] as Node;
    expect(rawLines['type']).toBe('array');
    const range = rawLines['items'] as Node;
    expect(range['properties']).toEqual({ from: { type: 'integer' }, to: { type: 'integer' } });
    expect(JSON.stringify(schema)).not.toContain('raw_text');
  });

  it("offers each question's values plus not_stated, with an evidence text", () => {
    const props = componentNode(schema)['properties'] as Node;
    for (const q of Object.keys(LOGIC_QUESTIONS) as (keyof typeof LOGIC_QUESTIONS)[]) {
      const answer = props[q] as Node;
      const answerProps = answer['properties'] as Node;
      expect((answerProps['value'] as Node)['enum']).toEqual([...LOGIC_QUESTIONS[q], 'not_stated']);
      expect((answerProps['evidence'] as Node)['type']).toBe('string');
    }
  });

  it('offers every vertical, so an out-of-scope component is labelled honestly (the gate drops it)', () => {
    const props = componentNode(schema)['properties'] as Node;
    expect((props['vertical'] as Node)['enum']).toEqual([...VERTICALS]);
  });

  it('uses no numeric or length constraints', () => {
    walk(schema, (n) => {
      for (const k of ['minimum', 'maximum', 'minLength', 'maxLength', 'minItems']) {
        expect(n[k], k).toBeUndefined();
      }
    });
  });
});

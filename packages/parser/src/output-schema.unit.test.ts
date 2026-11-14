import type { ComponentType } from '@betpromo/domain';
import { VERTICALS, activeTypes } from '@betpromo/domain';
import { describe, expect, it } from 'vitest';
import { parserTypes } from './instructions.ts';
import { outputJsonSchema } from './output-schema.ts';

const casinoOnly: ReadonlySet<ComponentType> = parserTypes(activeTypes(['casino']));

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
  const schema = outputJsonSchema(casinoOnly);

  it('is an object envelope with a promotions array', () => {
    expect(schema['type']).toBe('object');
    expect(Object.keys(schema['properties'] as Node)).toEqual(['promotions']);
  });

  it('has no optional parameter anywhere (structured outputs allow at most 24)', () => {
    walk(schema, (n) => {
      if (n['type'] === 'object') {
        expect(n['required']).toEqual(Object.keys(n['properties'] as Node));
        expect(n['additionalProperties']).toBe(false);
      }
    });
  });

  it('carries promotion and component fields as JSON text', () => {
    expect(Object.keys(promotionNode(schema)['properties'] as Node)).toEqual([
      'name',
      'raw_text',
      'promotion_fields',
      'components',
    ]);
    expect(Object.keys(componentNode(schema)['properties'] as Node)).toEqual([
      'type',
      'vertical',
      'fields',
    ]);
  });

  it('limits types to the active subset plus other, and verticals to the catalogue', () => {
    const props = componentNode(schema)['properties'] as Node;
    expect(new Set((props['type'] as Node)['enum'] as string[])).toEqual(new Set(casinoOnly));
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

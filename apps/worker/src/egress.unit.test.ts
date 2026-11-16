import { describe, expect, it } from 'vitest';
import { parseEgress } from './egress.ts';

describe('egress per scan target (gate G6)', () => {
  it('accepts a direct route', () => {
    expect(parseEgress({ kind: 'direct' })).toEqual({ kind: 'direct' });
  });

  it('refuses a kind that is not implemented and names G6', () => {
    expect(() => parseEgress({ kind: 'proxy', url: 'http://proxy.test:8080' })).toThrow(
      /unknown egress kind "proxy".*G6/,
    );
  });

  it('refuses extra keys on a direct route', () => {
    expect(() => parseEgress({ kind: 'direct', country: 'AM' })).toThrow(/invalid egress/);
  });
});

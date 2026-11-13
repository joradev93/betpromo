import dns from 'node:dns';
import http from 'node:http';
import net, { connect as namedConnect } from 'node:net';
import { describe, expect, it } from 'vitest';

/** Corpus tests run offline (AGENTS.md test policy). tests/corpus/no-network.setup.ts enforces it. */
describe('corpus tests have no network', () => {
  it('blocks fetch', async () => {
    await expect(fetch('http://example.com')).rejects.toThrow(/network is disabled/);
  });

  it('blocks raw sockets', () => {
    expect(() => net.connect(80, 'example.com')).toThrow(/network is disabled/);
    expect(() => net.createConnection(80, 'example.com')).toThrow(/network is disabled/);
    expect(() => new net.Socket().connect(80, 'example.com')).toThrow(/network is disabled/);
  });

  it('blocks a named import of net.connect', () => {
    expect(() => namedConnect(80, 'example.com')).toThrow(/network is disabled/);
  });

  it('blocks http requests', () => {
    expect(() => http.get('http://example.com')).toThrow(/network is disabled/);
  });

  it('blocks DNS', async () => {
    expect(() => dns.lookup('example.com', () => undefined)).toThrow(/network is disabled/);
    await expect(dns.promises.lookup('example.com')).rejects.toThrow(/network is disabled/);
  });
});

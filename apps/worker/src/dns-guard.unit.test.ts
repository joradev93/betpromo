/**
 * A host name that resolves to a private address is refused like a private address literal
 * (S08 left-to-do). DNS is an injected resolver here: no lookup leaves the machine.
 */
import { describe, expect, it } from 'vitest';
import type { Resolve } from './fetch-resource.ts';
import {
  isPrivateAddress,
  isPrivateHost,
  nodeFetcher,
  privateResolution,
} from './fetch-resource.ts';

const TABLE: Readonly<Record<string, readonly string[]>> = {
  'evil.test': ['10.0.0.5'],
  'mixed.test': ['93.184.216.34', '::ffff:127.0.0.1'],
  'ok.test': ['93.184.216.34', '2606:2800:220:1::'],
};
const asked: string[] = [];
const fake: Resolve = (host) => {
  asked.push(host);
  const a = TABLE[host];
  return a === undefined ? Promise.reject(new Error(`ENOTFOUND ${host}`)) : Promise.resolve(a);
};

describe('isPrivateAddress', () => {
  it('knows IPv4-mapped IPv6 and carrier-grade NAT addresses', () => {
    expect(isPrivateAddress('::ffff:10.0.0.1')).toBe(true);
    expect(isPrivateAddress('::ffff:127.0.0.1')).toBe(true);
    expect(isPrivateAddress('100.64.1.1')).toBe(true);
    expect(isPrivateAddress('100.127.255.255')).toBe(true);
  });

  it('keeps what a literal check already refuses', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '192.168.1.1',
      '172.16.0.1',
      '169.254.169.254',
      '::1',
      'fd00::1',
    ]) {
      expect(isPrivateAddress(ip)).toBe(true);
    }
  });

  it('lets public addresses through', () => {
    expect(isPrivateAddress('93.184.216.34')).toBe(false);
    expect(isPrivateAddress('100.128.0.1')).toBe(false);
    expect(isPrivateAddress('2606:2800:220:1::')).toBe(false);
  });
});

describe('privateResolution', () => {
  it('names a host that resolves to a private address', async () => {
    await expect(privateResolution('evil.test', fake)).resolves.toEqual({
      kind: 'private',
      message: 'evil.test resolves to a private address (10.0.0.5)',
    });
  });

  it('one private address among public ones is enough', async () => {
    await expect(privateResolution('mixed.test', fake)).resolves.toEqual({
      kind: 'private',
      message: 'mixed.test resolves to a private address (::ffff:127.0.0.1)',
    });
  });

  it('a host with only public addresses passes', async () => {
    await expect(privateResolution('ok.test', fake)).resolves.toBeUndefined();
  });

  it('an address literal is not looked up', async () => {
    asked.length = 0;
    await expect(privateResolution('10.0.0.5', fake)).resolves.toBeUndefined();
    await expect(privateResolution('[::1]', fake)).resolves.toBeUndefined();
    expect(asked).toEqual([]);
  });

  it('a host that does not resolve is refused, not let through', async () => {
    await expect(privateResolution('gone.test', fake)).resolves.toEqual({
      kind: 'unresolved',
      message: 'gone.test does not resolve',
    });
  });

  it('a lookup that does not answer in time is refused, not waited for (final review 6)', async () => {
    const never: Resolve = () => new Promise(() => undefined);
    await expect(privateResolution('slow.test', never, 20)).resolves.toEqual({
      kind: 'unresolved',
      message: 'slow.test does not resolve (no answer in 20 ms)',
    });
  });
});

describe('nodeFetcher and DNS', () => {
  it('refuses a host that resolves to a private address before sending anything', async () => {
    asked.length = 0;
    await expect(
      nodeFetcher({ resolve: fake })({ method: 'GET', url: 'http://evil.test/' }),
    ).rejects.toThrow('refused: evil.test resolves to a private address (10.0.0.5)');
    expect(asked).toEqual(['evil.test']);
  });
});

describe('isPrivateHost and IPv6 forms of private IPv4 (final review 1)', () => {
  // The URL parser rewrites `[::ffff:10.0.0.1]` to the hex form `[::ffff:a00:1]`.
  const host = (literal: string): string => new URL(`http://${literal}/`).hostname;

  it('refuses IPv4-mapped literals in the form the URL parser gives', () => {
    expect(host('[::ffff:10.0.0.1]')).toBe('[::ffff:a00:1]');
    expect(isPrivateHost(host('[::ffff:10.0.0.1]'))).toBe(true);
    expect(isPrivateHost(host('[::ffff:127.0.0.1]'))).toBe(true);
    expect(isPrivateHost(host('[::ffff:169.254.169.254]'))).toBe(true);
  });

  it('refuses IPv4-compatible, NAT64 and site-local forms of private addresses', () => {
    expect(isPrivateHost(host('[::127.0.0.1]'))).toBe(true);
    expect(isPrivateHost(host('[64:ff9b::10.0.0.1]'))).toBe(true);
    expect(isPrivateHost(host('[fec0::1]'))).toBe(true);
  });

  it('lets the same forms of a public address through', () => {
    expect(isPrivateHost(host('[::ffff:93.184.216.34]'))).toBe(false);
    expect(isPrivateHost(host('[64:ff9b::93.184.216.34]'))).toBe(false);
    expect(isPrivateHost(host('[2606:2800:220:1::]'))).toBe(false);
  });

  it('nodeFetcher refuses a mapped literal before sending anything', async () => {
    await expect(
      nodeFetcher({ resolve: fake })({ method: 'GET', url: 'http://[::ffff:127.0.0.1]:9/x' }),
    ).rejects.toThrow(/private address/);
  });
});

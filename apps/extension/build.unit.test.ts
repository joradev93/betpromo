import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { build } from './build.ts';

/** Names and contents of the entries of a zip file (local headers only; enough for our own zips). */
function unzip(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  let at = 0;
  while (buf.readUInt32LE(at) === 0x04034b50) {
    const method = buf.readUInt16LE(at + 8);
    const size = buf.readUInt32LE(at + 18);
    const nameLen = buf.readUInt16LE(at + 26);
    const extraLen = buf.readUInt16LE(at + 28);
    const name = buf.subarray(at + 30, at + 30 + nameLen).toString('utf8');
    const data = buf.subarray(at + 30 + nameLen + extraLen, at + 30 + nameLen + extraLen + size);
    out.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    at += 30 + nameLen + extraLen + size;
  }
  return out;
}

describe('extension build', () => {
  const out = mkdtempSync(join(tmpdir(), 'betpromo-ext-'));
  const built = build({ outDir: out, appOrigins: ['http://localhost:3100'] });

  it('writes an MV3 manifest with exactly the permissions of the plan', async () => {
    await built;
    const m = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8')) as Record<
      string,
      unknown
    >;
    expect(m['manifest_version']).toBe(3);
    // declarativeNetRequest: the no-cookie repeat must also carry no Origin header (G4: adjarabet's
    // feed answers 400 to the extension's Origin, 200 without one, like the nightly server fetch).
    expect(m['permissions']).toEqual([
      'debugger',
      'tabs',
      'scripting',
      'storage',
      'declarativeNetRequest',
    ]);
    expect(m['host_permissions']).toEqual(['<all_urls>']);
    expect(m['externally_connectable']).toEqual({ matches: ['http://localhost:3100/*'] });
    expect(typeof m['key']).toBe('string');
    expect(m['background']).toEqual({ service_worker: 'background.js', type: 'module' });
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(m['version']).toBe(pkg.version);
  });

  it('bundles the service worker and the content script', async () => {
    await built;
    expect(readdirSync(out).sort()).toEqual([
      'background.js',
      'betpromo-extension.zip',
      'content.js',
      'manifest.json',
    ]);
    expect(readFileSync(join(out, 'content.js'), 'utf8')).not.toMatch(/^import /m);
  });

  it('zips the same files', async () => {
    await built;
    const files = unzip(readFileSync(join(out, 'betpromo-extension.zip')));
    expect([...files.keys()].sort()).toEqual(['background.js', 'content.js', 'manifest.json']);
    for (const [name, data] of files) expect(data.equals(readFileSync(join(out, name)))).toBe(true);
  });
});

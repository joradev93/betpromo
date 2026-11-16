import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { extensionIdOf } from './identity.ts';

const manifest = JSON.parse(
  readFileSync(fileURLToPath(new URL('../manifest.json', import.meta.url)), 'utf8'),
) as { key: string };
const webId = readFileSync(
  fileURLToPath(new URL('../../web/src/lib/extension-id.ts', import.meta.url)),
  'utf8',
);

describe('stable extension id (D9: pinned public key)', () => {
  it('computes the Chrome id of a public key', () => {
    // Chrome: sha256 of the DER public key, first 32 hex digits mapped 0-f → a-p.
    expect(extensionIdOf(manifest.key)).toMatch(/^[a-p]{32}$/);
  });

  it('the web app pings the id that the pinned key gives', () => {
    expect(webId).toContain(`'${extensionIdOf(manifest.key)}'`);
  });
});

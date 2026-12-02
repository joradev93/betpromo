/**
 * The counter-offer stance in Settings (S10h spec §7.5): saved on the workspace; until one is
 * saved, the stance of the newest batch, then conservative.
 */
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../../../worker/src/test/db.ts';
import { loadSavedStance, saveStance } from './generation-store.ts';

let client: Client;
let drop: () => Promise<void>;

beforeAll(async () => {
  ({ client, drop } = await freshDatabase('betpromo_s10h_stance'));
  await client.query(
    `INSERT INTO workspace (id, name, products, jurisdictions, created_at)
     VALUES ('default', 'Acme', '["casino"]', '[]', now())`,
  );
});

afterAll(async () => {
  await drop();
});

describe('stance', () => {
  it('is conservative with nothing saved and no batch', async () => {
    expect(await loadSavedStance(client)).toBe('conservative');
  });

  it("is the newest batch's stance until one is saved", async () => {
    await client.query(
      `INSERT INTO generation_batches (settings, created_at)
       VALUES ('{"count":1,"verticals":["casino"],"stance":"aggressive"}', now())`,
    );
    expect(await loadSavedStance(client)).toBe('aggressive');
  });

  it('is the saved one once saved, whatever the batches say', async () => {
    await saveStance(client, 'conservative');
    expect(await loadSavedStance(client)).toBe('conservative');
    await saveStance(client, 'aggressive');
    expect(await loadSavedStance(client)).toBe('aggressive');
  });
});

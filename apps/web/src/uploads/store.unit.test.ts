import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  MAX_UPLOAD_BYTES,
  MissingStagedFile,
  promoteFiles,
  stageFile,
  stagedPath,
  unstageFile,
  uploadsDir,
} from './store.ts';

const CSV = new TextEncoder().encode('name,bonus\nWelcome,100\nReload,50\n');
const NOW = new Date('2026-11-30T12:00:00Z');
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'uploads-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('uploadsDir', () => {
  it('uses BETPROMO_UPLOADS_DIR when set', () => {
    expect(uploadsDir({ BETPROMO_UPLOADS_DIR: '/x/y' })).toBe('/x/y');
  });
  it('a relative BETPROMO_UPLOADS_DIR is taken from the repo root, as the worker takes it', () => {
    // The web app runs in apps/web and the worker elsewhere: both must find the same folder.
    const d = uploadsDir({ BETPROMO_UPLOADS_DIR: 'data/uploads' });
    expect(d).toBe(uploadsDir({}));
  });
  it('defaults to data/uploads at the repo root', () => {
    const d = uploadsDir({});
    expect(d.endsWith('/data/uploads')).toBe(true);
    expect(d.includes('/apps/web/')).toBe(false);
  });
});

describe('stageFile', () => {
  it('stages a CSV under staging/<id>', async () => {
    const staged = await stageFile(dir, 'promos.csv', CSV, NOW);
    expect(staged).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: 'promos.csv',
      size: CSV.length,
    });
    expect(new Uint8Array(await readFile(join(dir, 'staging', staged.id)))).toEqual(CSV);
  });

  it('refuses a wrong extension', async () => {
    await expect(stageFile(dir, 'run.exe', CSV, NOW)).rejects.toThrow(
      /PDF, DOCX, TXT, CSV or XLSX/,
    );
  });

  it('refuses a file whose content does not match its extension', async () => {
    await expect(stageFile(dir, 'terms.pdf', CSV, NOW)).rejects.toThrow(/does not match/);
  });

  it('accepts a .txt file whose content reads as CSV', async () => {
    const table = new TextEncoder().encode('a,b\n1,2\n3,4\n5,6\n');
    await expect(stageFile(dir, 'terms.txt', table, NOW)).resolves.toMatchObject({
      name: 'terms.txt',
    });
  });

  it('refuses a file detectFormat cannot recognise', async () => {
    await expect(
      stageFile(dir, 'a.txt', new Uint8Array([0xff, 0xfe, 0x00, 0xd8, 0x00]), NOW),
    ).rejects.toThrow();
  });

  it('refuses 5 MB + 1 byte and accepts exactly 5 MB', async () => {
    await expect(
      stageFile(dir, 'big.txt', new Uint8Array(MAX_UPLOAD_BYTES + 1).fill(97), NOW),
    ).rejects.toThrow('This file is larger than 5 MB.');
    await expect(
      stageFile(dir, 'ok.txt', new Uint8Array(MAX_UPLOAD_BYTES).fill(97), NOW),
    ).resolves.toBeDefined();
  });

  it('removes staged files older than 3 days on the next stage', async () => {
    const old = await stageFile(dir, 'old.csv', CSV, NOW);
    const fresh = await stageFile(dir, 'fresh.csv', CSV, NOW);
    const oldTime = new Date(NOW.getTime() - 3 * 86_400_000 - 1000);
    await utimes(join(dir, 'staging', old.id), oldTime, oldTime);
    const next = await stageFile(dir, 'next.csv', CSV, NOW);
    const left = await readdir(join(dir, 'staging'));
    expect(left.sort()).toEqual([fresh.id, next.id].sort());
  });
});

describe('stagedPath', () => {
  it('rejects an id that is not a UUID', () => {
    expect(() => stagedPath(dir, '../x')).toThrow();
    expect(() => stagedPath(dir, 'abc')).toThrow();
  });
  it('accepts a UUID', () => {
    const id = '123e4567-e89b-42d3-a456-426614174000';
    expect(stagedPath(dir, id)).toBe(join(dir, 'staging', id));
  });
});

describe('unstageFile', () => {
  it('removes the file and ignores a missing one', async () => {
    const s = await stageFile(dir, 'a.csv', CSV, NOW);
    await unstageFile(dir, s.id);
    await expect(stat(stagedPath(dir, s.id))).rejects.toThrow();
    await expect(unstageFile(dir, s.id)).resolves.toBeUndefined();
  });
});

describe('promoteFiles', () => {
  it('moves files to <dir>/<id> and undo moves them back', async () => {
    const a = await stageFile(dir, 'a.csv', CSV, NOW);
    const b = await stageFile(dir, 'b.csv', CSV, NOW);
    const r = await promoteFiles(dir, [a.id, b.id]);
    expect(r.moved).toEqual([a.id, b.id]);
    expect((await stat(join(dir, a.id))).isFile()).toBe(true);
    await expect(stat(stagedPath(dir, a.id))).rejects.toThrow();
    await r.undo();
    expect((await stat(stagedPath(dir, a.id))).isFile()).toBe(true);
    await expect(stat(join(dir, b.id))).rejects.toThrow();
  });

  it('throws MissingStagedFile naming the id, and undoes earlier moves', async () => {
    const a = await stageFile(dir, 'a.csv', CSV, NOW);
    const gone = '123e4567-e89b-42d3-a456-426614174000';
    await mkdir(join(dir, 'staging'), { recursive: true });
    const err = await promoteFiles(dir, [a.id, gone]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(MissingStagedFile);
    expect((err as MissingStagedFile).id).toBe(gone);
    expect((await stat(stagedPath(dir, a.id))).isFile()).toBe(true);
    await expect(stat(join(dir, a.id))).rejects.toThrow();
  });
});

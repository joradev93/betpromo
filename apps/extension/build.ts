/**
 * Builds the unpacked extension into dist/ and zips it (owner decision D10: a folder and a zip;
 * docs/distribution.md §2). `pnpm extension:build`; APP_ORIGINS (comma-separated) adds origins
 * that may talk to the extension, besides the local app.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';
import { build as esbuild } from 'esbuild';

const HERE = fileURLToPath(new URL('.', import.meta.url));
export const DIST = join(HERE, 'dist');
export const DEFAULT_APP_ORIGINS = ['http://localhost:3100'] as const;
const FILES = ['background.js', 'content.js', 'manifest.json'] as const;

export interface BuildOptions {
  readonly outDir?: string;
  readonly appOrigins?: readonly string[];
}

/** A zip of `files` (deflate), enough for Chrome and for unzip tools. */
export function zip(files: readonly { name: string; data: Buffer }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8');
    const packed = deflateRawSync(f.data);
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(0, 10);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(0, 12);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(f.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, packed);
    centrals.push(central, name);
    offset += local.length + name.length + packed.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

export async function build(opts: BuildOptions = {}): Promise<void> {
  const out = opts.outDir ?? DIST;
  const origins = opts.appOrigins ?? DEFAULT_APP_ORIGINS;
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });

  const common = {
    bundle: true,
    target: 'chrome120',
    minify: false,
    legalComments: 'none',
  } as const;
  await esbuild({
    ...common,
    entryPoints: [join(HERE, 'src/background.ts')],
    format: 'esm',
    outfile: join(out, 'background.js'),
  });
  await esbuild({
    ...common,
    entryPoints: [join(HERE, 'src/content.ts')],
    format: 'iife',
    outfile: join(out, 'content.js'),
  });

  const pkg = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8')) as { version: string };
  const manifest = JSON.parse(readFileSync(join(HERE, 'manifest.json'), 'utf8')) as Record<
    string,
    unknown
  >;
  manifest['version'] = pkg.version;
  manifest['externally_connectable'] = { matches: origins.map((o) => `${new URL(o).origin}/*`) };
  writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const files = FILES.map((name) => ({ name, data: readFileSync(join(out, name)) }));
  writeFileSync(join(out, 'betpromo-extension.zip'), zip(files));
}

const isMain = process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const extra = (process.env['APP_ORIGINS'] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  await build({ appOrigins: [...DEFAULT_APP_ORIGINS, ...extra] });
  console.log(`Extension built in ${DIST}`);
}

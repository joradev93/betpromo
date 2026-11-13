import { readFileSync } from 'node:fs';

const SOURCE = new URL('../bookmarklet.js', import.meta.url);

/** The bookmarklet as plain JavaScript (tools/capture/bookmarklet.js). */
export function bookmarkletSource(): string {
  return readFileSync(SOURCE, 'utf8');
}

/** The bookmarklet as a `javascript:` URL to paste into a browser bookmark. */
export function bookmarkletUrl(): string {
  const code = bookmarkletSource()
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('//'))
    .join('\n');
  return `javascript:${encodeURIComponent(code)}`;
}

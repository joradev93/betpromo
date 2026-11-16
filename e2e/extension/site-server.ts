/**
 * A tiny local site for the extension e2e (S07): one server-rendered promotions list, one
 * client-rendered list fed by a JSON endpoint, and three promotion pages. Structure only; no real
 * competitor content.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE = fileURLToPath(new URL('./site/', import.meta.url));
export const SITE_PORT = 4100;

const PROMOTIONS = {
  items: [
    { id: 'a', title: 'Welcome bonus', url: '/promo-a.html' },
    { id: 'b', title: 'Weekly cashback', url: '/promo-b.html' },
    { id: 'c', title: 'Free spins Friday', url: '/promo-c.html' },
  ],
};

createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (path === '/api/promotions') {
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(PROMOTIONS));
    return;
  }
  const file = path === '/' ? 'promotions.html' : path.slice(1);
  if (!/^[a-z-]+\.html$/.test(file)) {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
    return;
  }
  try {
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end(readFileSync(join(SITE, file)));
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  }
}).listen(SITE_PORT, '127.0.0.1');

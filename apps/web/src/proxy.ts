import { type NextRequest, NextResponse } from 'next/server';
import { type Access, PATHNAME_HEADER, accessFor } from './auth/access.ts';
import { routeFor } from './auth/route-rule.ts';
import { SESSION_COOKIE } from './auth/session.ts';
import { dbPool } from './lib/db.ts';

/**
 * The access gate (spec §5.6). Runs on every matched request, client-side navigations included,
 * where the (app) layout does not re-render. Without a `bp_session` cookie the database is not
 * read. `/sign-in` and `/sign-up` are always let through, so a cookie that outlives its session
 * cannot loop: those pages decide for themselves.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const path = request.nextUrl.pathname;
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const route = await routeOf(path, token);
  if (route !== 'allow' && 'unauthorized' in route) {
    return NextResponse.json({ error: 'Not signed in.' }, { status: 401 });
  }
  if (route !== 'allow') return NextResponse.redirect(new URL(route.redirect, request.url));
  // Always overwritten, so a client cannot choose the path the layout checks.
  const headers = new Headers(request.headers);
  headers.set(PATHNAME_HEADER, path);
  return NextResponse.next({ request: { headers } });
}

async function routeOf(path: string, token: string | undefined): Promise<Access> {
  if (token === undefined) return routeFor({ path, hasSession: false, hasWorkspace: false });
  const client = await dbPool().connect();
  try {
    return (await accessFor(client, { path, token, now: new Date() })).route;
  } finally {
    client.release();
  }
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};

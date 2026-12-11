/**
 * The access rules (spec 5.6) as a pure function. `path` is the URL pathname.
 * Static assets are filtered out earlier, by the proxy matcher.
 */
export function routeFor(input: {
  path: string;
  hasSession: boolean;
  hasWorkspace: boolean;
}): { redirect: string } | { unauthorized: true } | 'allow' {
  const { path, hasSession, hasWorkspace } = input;
  const under = (prefix: string) => path === prefix || path.startsWith(`${prefix}/`);
  const isAuthPage = path === '/sign-in' || path === '/sign-up';

  // Auth pages are always allowed, even with a session. A stale cookie (its session row is
  // gone or expired) must not loop between the pages and the proxy; the pages redirect a
  // logged-in user themselves.
  if (isAuthPage) return 'allow';
  // The landing page is public and static (spec stage 00): everyone sees it, with or without a
  // session, and its screenshots (apps/web/public/landing/) with it.
  if (path === '/' || path.startsWith('/landing/')) return 'allow';
  if (!hasSession) {
    if (under('/api/extension')) return 'allow';
    // An API call gets a 401, not a redirect: a fetch would re-send its body to /sign-in.
    if (under('/api')) return { unauthorized: true };
    return { redirect: '/sign-in' };
  }
  if (!hasWorkspace) {
    if (under('/onboarding') || under('/extension') || under('/primitives') || under('/api'))
      return 'allow';
    return { redirect: '/onboarding' };
  }
  if (under('/onboarding')) return { redirect: '/dashboard' };
  return 'allow';
}

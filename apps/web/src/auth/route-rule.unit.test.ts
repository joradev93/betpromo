import { describe, expect, it } from 'vitest';
import { routeFor } from './route-rule.ts';

const anon = { hasSession: false, hasWorkspace: false };
const fresh = { hasSession: true, hasWorkspace: false };
const done = { hasSession: true, hasWorkspace: true };

describe('routeFor: no session', () => {
  it.each([
    '/',
    '/landing/compare.png',
    '/sign-in',
    '/sign-up',
    '/api/extension/manifest',
    '/api/extension/x/y',
  ])('allows %s', (path) => expect(routeFor({ path, ...anon })).toBe('allow'));
  it.each(['/dashboard', '/onboarding', '/scan', '/extension', '/primitives'])(
    'sends %s to /sign-in',
    (path) => expect(routeFor({ path, ...anon })).toEqual({ redirect: '/sign-in' }),
  );
  it.each(['/api/other', '/api/onboarding/files', '/api/extensions'])(
    'answers %s with 401, not a redirect',
    (path) => expect(routeFor({ path, ...anon })).toEqual({ unauthorized: true }),
  );
});

describe('routeFor: session, no workspace', () => {
  it.each([
    '/',
    '/onboarding',
    '/extension',
    '/primitives',
    '/api/anything',
    '/api/extension/manifest',
  ])('allows %s', (path) => expect(routeFor({ path, ...fresh })).toBe('allow'));
  it.each(['/dashboard', '/scan', '/scan/sources', '/promotions'])(
    'sends %s to /onboarding',
    (path) => expect(routeFor({ path, ...fresh })).toEqual({ redirect: '/onboarding' }),
  );
});

describe('routeFor: auth pages with a session', () => {
  it('allows /sign-in with a session and no workspace', () => {
    expect(routeFor({ path: '/sign-in', ...fresh })).toBe('allow');
  });
});

describe('routeFor: session and workspace', () => {
  it('allows /sign-up (the page redirects a real session itself)', () => {
    expect(routeFor({ path: '/sign-up', ...done })).toBe('allow');
  });
  it('sends /onboarding to /dashboard', () => {
    expect(routeFor({ path: '/onboarding', ...done })).toEqual({ redirect: '/dashboard' });
  });
  it.each(['/dashboard', '/scan', '/scan/sources', '/extension', '/primitives', '/api/x'])(
    'allows %s',
    (path) => expect(routeFor({ path, ...done })).toBe('allow'),
  );
});

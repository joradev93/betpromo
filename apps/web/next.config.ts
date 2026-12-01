import type { NextConfig } from 'next';
import { loadRootEnv } from './src/lib/root-env.ts';
import { MAX_BODY_BYTES } from './src/uploads/limits.ts';

// The BETPROMO_* settings of the repo-root .env (scan limits, competitor limit, uploads folder),
// the same file the worker reads; a variable already set wins.
loadRootEnv();

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The proxy sees /api/onboarding/files; Next buffers its body and cuts it at this size (default 10 MB).
  experimental: { proxyClientMaxBodySize: MAX_BODY_BYTES },
};

export default config;

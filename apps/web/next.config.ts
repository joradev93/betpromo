import type { NextConfig } from 'next';
import { MAX_BODY_BYTES } from './src/uploads/limits.ts';

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The proxy sees /api/onboarding/files; Next buffers its body and cuts it at this size (default 10 MB).
  experimental: { proxyClientMaxBodySize: MAX_BODY_BYTES },
};

export default config;

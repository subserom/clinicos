import type { NextConfig } from 'next';
import { resolve } from 'node:path';
const codespacesOrigin =
  process.env.NODE_ENV === 'development' && process.env.CODESPACES === 'true'
    ? (
        require(resolve(__dirname, '../../packages/config/src/origin.ts')) as {
          resolveAppOrigin: () => string;
        }
      ).resolveAppOrigin()
    : undefined;
const config: NextConfig = {
  ...(codespacesOrigin ? { allowedDevOrigins: [new URL(codespacesOrigin).hostname] } : {}),
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.API_INTERNAL_URL || 'http://127.0.0.1:4000'}/api/:path*`,
      },
    ];
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};
export default config;

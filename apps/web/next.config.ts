import type { NextConfig } from 'next';
import { resolve } from 'node:path';

// Vercel serves the API as a Next.js function, without a loopback API process.
// The only value inlined here is the public HTTPS origin for server-side fetches.
const onVercel = process.env.VERCEL === '1' && process.env.VERCEL_ENV === 'production';
function hostedOrigin() {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const origin = process.env.APP_ORIGIN || (host && 'https://' + host);
  if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin) {
    throw new Error('Configure the exact production HTTPS origin before building.');
  }
  return origin;
}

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
  ...(onVercel
    ? {
        env: { API_INTERNAL_URL: hostedOrigin() },
        pageExtensions: ['tsx', 'ts', 'jsx', 'js', 'mjs'],
        outputFileTracingRoot: resolve(__dirname, '../..'),
        outputFileTracingIncludes: {
          '/api/*': ['../api/dist/**/*.js', '../../node_modules/.prisma/client/**'],
        },
        outputFileTracingExcludes: {
          '/*': ['../../**/.data/**', '../../**/.env*'],
        },
      }
    : {}),
  poweredByHeader: false,
  webpack(config, { nextRuntime }) {
    if (onVercel && nextRuntime === 'nodejs') {
      // Load the tsc output with Node, preserving Nest decorators and ESM interop.
      const entry = '@clinicos/api/dist/apps/api/src/app.js';
      config.externals.unshift({ [entry]: 'commonjs ' + entry });
    }
    return config;
  },
  async rewrites() {
    if (onVercel) return [];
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

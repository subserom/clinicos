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
  env: {
    OS_HOSTED_SESSION: onVercel ? '1' : '0',
    ...(onVercel ? { API_INTERNAL_URL: hostedOrigin() } : {}),
  },
  ...(codespacesOrigin ? { allowedDevOrigins: [new URL(codespacesOrigin).hostname] } : {}),
  ...(onVercel
    ? {
        pageExtensions: ['tsx', 'ts', 'jsx', 'js', 'mjs'],
        outputFileTracingRoot: resolve(__dirname, '../..'),
        outputFileTracingIncludes: {
          '/*': ['../../node_modules/.prisma/client/**'],
          '/api/*': ['../api/dist/vercel.cjs'],
        },
        outputFileTracingExcludes: {
          '/*': ['../../**/.data/**', '../../**/.env*'],
        },
      }
    : {}),
  poweredByHeader: false,
  webpack(config, { nextRuntime }) {
    if (onVercel && nextRuntime === 'nodejs') {
      // Keep the precompiled Nest server intact when Next builds the API route.
      const entry = '@clinicos/api/dist/vercel.cjs';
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
  async redirects() {
    if (!onVercel) return [];
    // The login session and CSRF checks use one origin. Vercel's Visit button
    // can open a deployment or branch alias. Move the browser before sign-in,
    // never redirect API requests containing credentials.
    const origin = hostedOrigin();
    const aliases = new Set([process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]);
    const routes = ['/', '/login/:path*', '/join', '/welcome'];
    return [...aliases].flatMap((host) => {
      if (!host || host === new URL(origin).hostname || !/^[a-z0-9-]+\.vercel\.app$/i.test(host))
        return [];
      return routes.map((source) => ({
        source,
        has: [{ type: 'host' as const, value: host }],
        destination: origin + source,
        permanent: false,
      }));
    });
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

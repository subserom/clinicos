// Loaded only for the hosted build. Nest keeps ownership of JSON limits, session
// cookies, origin checks, permissions and error handling on every API route.
import { createApp } from '@clinicos/api/dist/apps/api/src/app.js';
import { demoDatabase } from '../../../../scripts/vercel-database.mjs';

export const config = { api: { bodyParser: false, externalResolver: true } };

let server;
async function initialize() {
  process.env.DATABASE_URL = demoDatabase(process.env.DATABASE_URL).runtime;
  process.env.APP_ORIGIN = process.env.API_INTERNAL_URL;
  process.env.COOKIE_SECURE = 'true';
  const app = await createApp();
  return app.getHttpAdapter().getInstance();
}

export default async function handler(req, res) {
  server ??= initialize().catch((error) => {
    server = undefined;
    throw error;
  });
  const express = await server;
  // Remove the catch-all route parameter and let Express parse the original URL.
  delete req.query;
  express(req, res);
}

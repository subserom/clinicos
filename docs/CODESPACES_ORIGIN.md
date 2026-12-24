# Development login address policy

At the user's explicit request, exact Origin matching is disabled **only when NODE_ENV=development**. The username/password form no longer redirects to a canonical address or makes an origin-preflight request. Sign in directly from the private forwarded browser URL.

The original middleware remains in apps/api/src/app.ts. Production, test and unset NODE_ENV still require exact equality with the configured browser origin. Production retains HTTPS and Secure-cookie startup requirements. No wildcard CORS or Host/Forwarded-header trust was added.

All environments still require JSON content type and the X-Clinicos-CSRF custom header on mutations. Browser cross-origin custom-header requests require a successful CORS preflight, which this API does not grant. Sessions, password verification, rate limits, platform permissions and tenant/branch authorization are unchanged. This is not an unauthenticated admin route.

Keep the Codespaces web port Private; leave API/database ports unforwarded. Use npm run dev for the private development instance and DEV_DEMO_ACCESS=false for ordinary username login. Restart the existing API/web processes after pulling this change. Do not run the development launcher as a production deployment.

## Restarting after a Codespace stops

With the default local PostgreSQL connection (`clinicos` on loopback port 5432), `npm run dev` checks the login schema before launching the API and web server. If the connection is refused, it starts the Compose `db` service once without recreating existing containers, waits for health, then checks again. Remote databases and custom ports are managed separately.

If the launcher reports missing login tables, run `npm run db:migrate && npm run dev`. For a Docker startup failure inspect `docker compose ps -a db` and `docker compose logs --tail=30 db`. Preserve the existing volume and credentials. Once both servers are running, `curl -fsS http://127.0.0.1:3000/api/health` should return `{"status":"ok"}` through the web proxy.

## Origin checks

APP_ORIGIN and trusted Codespaces metadata still supply cookie-security and Next development-asset configuration, but cannot produce CSRF_ORIGIN errors from the API in development mode. The development-only browser-origin metadata endpoint is informational; the password-login screen no longer uses it to navigate.

Validation: 51 unit/API tests passed, including JSON/custom-header enforcement in development and mismatched/missing Origin rejection in production. Both builds and strict type checks passed. A real browser signed the requested synthetic administrator in directly from a localhost alias differing from APP_ORIGIN and reached Platform Admin without any redirect.

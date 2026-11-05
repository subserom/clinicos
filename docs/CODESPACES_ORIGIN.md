# Codespaces Origin 403 diagnosis and fix

The API previously compared the browser's `Origin` directly with a raw `APP_ORIGIN` string. The supplied development configuration used `http://localhost:3000`, whereas a Codespaces browser sends an HTTPS forwarded origin. A trailing slash in explicit configuration could also cause a mismatch. This denial is separate from authentication/role denials.

The API now resolves **one exact canonical origin** at startup:

- An explicit custom-domain `APP_ORIGIN` wins; only HTTP(S) origins without credentials, paths, query, fragment or wildcards are accepted.
- In `NODE_ENV=development` and `CODESPACES=true`, a missing/loopback **or stale Codespaces-forwarded** `APP_ORIGIN` is replaced by the exact HTTPS URL from trusted `CODESPACE_NAME`, `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN` (default `app.github.dev`) and `WEB_PORT` (default `3000`) environment metadata. The forwarded origin is not taken from incoming request headers.
- Outside that case, explicit `APP_ORIGIN` is required. Production never derives trust from Codespaces metadata and still requires HTTPS and `COOKIE_SECURE=true`.

No request `Host`, `Forwarded`, `X-Forwarded-Host`, arbitrary Codespaces subdomain or reflected Origin grants trust. Missing/wrong Origin still receives 403 (`CSRF_ORIGIN`). The custom CSRF header and JSON content type are independently mandatory. HTTPS origins use Secure cookies, including development Codespaces. Next's development-server origin configuration is limited to that same exact configured hostname.

The temporary developer-login screen obtains the canonical Codespaces address from a development-only API response and navigates to it before submitting the login request if the browser origin differs. This keeps exact-Origin CSRF enforcement intact. Restart the API and web processes after updating the branch. If a mismatch persists on the canonical URL, inspect the Origin header arriving at the API through the Next.js proxy.

Username/password login now uses a separate development-only `GET /api/auth/browser-origin` endpoint, independent of `DEV_DEMO_ACCESS`. On a mismatched address it navigates to the configured origin before the form is filled, and rechecks before submitting credentials. No username/password is sent to a URL query or persisted in browser storage. Production returns no development origin and retains the existing strict CSRF checks.

The development launcher also resolves and prints one non-secret canonical browser origin before spawning either server, then passes the same APP_ORIGIN to both. This prevents per-application dotenv files from producing conflicting origins. The actual browser test with developer access disabled navigated from 127.0.0.1 to the configured localhost origin and successfully signed the synthetic admin into Platform Admin without a 403. The integration test covers the Codespaces HTTPS canonical origin with developer access disabled; production does not disclose the development origin. 51 unit/API tests, type checks and both builds passed.

Run `npm run dev` (the API dev script explicitly sets NODE_ENV). For a custom port, set `WEB_PORT` to the browser-facing Next port and configure Next to use the same port. For a different forwarded hostname, set `APP_ORIGIN` to its exact HTTPS origin without a path. Restart the API after changing origin configuration; access the app through the Next port, not the API port. Do not add wildcard CORS, remove Origin validation or disable the CSRF header to fix a 403.

## Private ports

In the **actual Codespace's** Ports panel, keep port **3000 → Port Visibility → Private**, and do not forward 4000 or 5432. Alternatively run `gh codespace ports visibility 3000:private --codespace YOUR_CODESPACE_NAME`, then inspect `gh codespace ports --codespace YOUR_CODESPACE_NAME` and confirm privacy. Do not make ports public to solve an Origin error.

With temporary developer access enabled, the root `npm run dev` launcher now enforces and checks private visibility before starting servers in Codespaces; it fails closed when the port or CLI access is unavailable. The web dev server binds loopback. See DEVELOPER_LOGIN.md for the supported launch sequence.

This task runs in a Codex cloud machine, with no CODESPACE_NAME/CODESPACES runtime metadata. `gh codespace list` currently returns no accessible Codespaces, so the actual forwarded-port visibility and reported external URL cannot be verified from here. The local review API/web/database remain on loopback. Provide the browser origin (no tokens/query strings) to verify a specific external failure.

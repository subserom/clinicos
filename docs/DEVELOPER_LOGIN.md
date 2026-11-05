# Temporary passwordless developer login

This temporary feature authenticates one configured synthetic identity into the existing metadata-only Platform Admin dashboard. It is not an alternative authentication mechanism for regular users, and grants no tenant memberships or clinical-record access.

## Enable in a private development workspace

Apply migrations (`npm run db:generate`, `npm run db:migrate` using the correct synthetic database) and configure server-side values in the existing ignored local environment file or Codespace settings:

```dotenv
NODE_ENV=development
DEV_DEMO_ACCESS=true
DEV_DEMO_EMAIL=developer@demo.clinicos.test
```

Choose a dedicated, unused synthetic **.test** email, not an existing staff account. The email above is an example identity, not a credential. There is no developer password, token in a URL, shared login secret, or client-side admin grant.

In the actual Codespace's Ports panel, forward **3000 as Private** before starting. Keep the API and database unforwarded; close unnecessary forwarded 4000/5432 ports. Start from the repo root with `npm run dev`. If loading an ignored file other than `.env`, use `node --env-file=.env.local scripts/start-dev.mjs` from the repo root. The API dev script explicitly uses development mode; the web dev server binds loopback.

When developer access is enabled inside Codespaces, the root development launcher uses GitHub CLI to set the existing web/API/database forwarded ports to **private** and reads back their visibility. It fails closed if the web port is not already forwarded, CLI authorization is unavailable or privacy cannot be confirmed. Do not bypass the launcher, make the port public, or change visibility while this feature is enabled. The guard is a launch-time check, not continuous monitoring of later owner changes.

Open the private Next browser URL (port 3000). Codespaces must authenticate you at its private forwarding gateway. The login screen shows **دخول كمطوّر** / **Developer login** only when both the frontend is running in development mode and the backend reports that the developer gate is enabled. Clicking it opens **إدارة المنصة / Platform administration** directly, with no password form. Logout revokes the session normally; refresh keeps an authenticated developer on Platform Admin.

The current task workspace is Codex cloud, not an identified Codespace: no CODESPACE_NAME is injected and `gh codespace list` returns no accessible Codespaces. Local functionality can be tested here, but an actual Codespaces port's privacy and external Origin cannot be claimed verified until that workspace is accessible. No public developer-login URL has been created.

## Server-side protections

- Literal `DEV_DEMO_ACCESS=true`, `NODE_ENV=development` and a valid explicit synthetic `DEV_DEMO_EMAIL` are all required. Missing/other flag values disable the feature. Startup rejects a true flag outside development, including production and test environments; it also rejects a missing/non-synthetic identity.
- `POST /api/auth/developer-login` accepts exactly `{}`. Email/user ID/admin flags supplied by a request are rejected. The endpoint is throttled and uses the same JSON/custom CSRF-header middleware as other mutations. Exact-Origin matching is now development-exempt at the user’s request; production remains strict (see CODESPACES_ORIGIN.md). When disabled it returns 404 for otherwise valid requests.
- `GET /api/auth/developer-access` exposes only `{enabled: boolean}`, never an identity, password or session token. The production frontend does not render the developer button even against a mistakenly development-configured backend.
- One unique nullable `User.developerDemoKey` marker identifies the account created by this mechanism. Account creation and session creation are atomic. A matching ordinary email fails with a conflict; it is **never promoted or modified**. A marker configured for a different email is rejected, not renamed. Revoked platform-admin status is not silently restored.
- The generated account has a fresh random, salted scrypt password hash that is never exposed. Ordinary password login explicitly rejects marked accounts. Regular users retain their existing login/session/RBAC flows.
- Developer sessions use the normal opaque digest-backed, HttpOnly, SameSite cookie, expiry and logout machinery with a `Session.developerDemo` marker. HTTPS forwarded origins set Secure cookies. Every authenticated developer request rechecks the environment, flag, configured email, identity marker and current admin status. Invalid developer sessions are deleted. Standard sessions for ordinary users are unaffected.
- All developer sessions are revoked on API startup, preventing revival across restarts or environment transitions. Turning off the flag immediately denies them; restart is required when changing deployed environment values.
- No tenant membership is added. Platform metadata access never bypasses tenant/branch authorization, and previously authorized platform operators are not demoted or changed.

## Origin mismatch is a separate fix

See [CODESPACES_ORIGIN.md](CODESPACES_ORIGIN.md). The localhost default did not match the HTTPS forwarded browser Origin. Configuration now resolves a single exact trusted origin from explicit configuration or trusted development Codespaces metadata; it never trusts a request Host or arbitrary `*.app.github.dev` origins. Missing Origin, mismatched Origin, missing CSRF header and non-JSON mutations remain denied. The UI distinguishes an Origin failure from a permission failure.

## Disable now

Set `DEV_DEMO_ACCESS=false` (or remove it) and restart using the root development launcher. The button disappears; the route is unavailable and developer sessions are invalid. Keep the Codespaces port private. `npm run start`/production deployments must have `NODE_ENV=production`, `COOKIE_SECURE=true`, a confirmed HTTPS `APP_ORIGIN`, and no true developer flag. Never deploy using `npm run dev`.

## Remove before launch

1. Turn the flag off, stop temporary development services and revoke sessions where `developerDemo=true` **or** their user has the developer marker. Explicitly demote the marked account (`platformAdmin=false`). These are operator database operations scoped to the marker, never a broad update of user accounts.
2. Remove the marked synthetic account only after confirming it has no memberships/records requiring preservation; otherwise retain it as a demoted inaccessible synthetic account until controlled cleanup. Never delete clinical/financial records to remove a login feature.
3. Remove the developer routes, config helper, bootstrap method, frontend availability request/button, translations and relevant tests. Keep the independent Origin/CSRF correction. Keep regular authentication and authorization unchanged.
4. Remove DEV_DEMO_* runtime requirements/values from Codespaces, CI and hosting settings. The existing production startup failure must remain until the temporary path has actually been removed.
5. Add a **new forward migration** to drop the marker columns/index after data cleanup and code removal. Do not edit applied migration history or remove the additive migration from existing environments.
6. Verify the endpoint is absent, the button is absent in production, standard authentication still passes and cross-tenant access still fails. Complete the remaining production authentication/security release gates separately.

This is a private synthetic-development convenience, not production authentication or authorization to use real patient information.

## Validation in this task

Validated against an isolated PostgreSQL test database and the synthetic review database:

- 47 unit/API tests passed, including exact-Origin/CSRF failures, enabled/disabled gates, production startup rejection, ordinary production HTTPS authentication, identity collisions, revocation/expiry, tenant denials and private-port guard failures.
- Desktop/mobile developer login, Platform Admin entry, refresh and logout passed in development. The regular-user registration, branch and invitation workflows passed with the feature enabled and disabled.
- The production frontend hid the button even when queried against a development-enabled backend; the disabled endpoint remained unavailable during browser checks.
- Strict API/web/tools type checking, production builds and Prisma schema validation passed. No packages were installed and no production services or real patient datasets were used.

These results verify the code and local review runtime, not the privacy or Origin configuration of an inaccessible external Codespace. The independent Origin correction is committed separately from the temporary login feature. No merge into main was performed.

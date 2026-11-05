# Reviewing the ClinicOS foundation

This is a development review of the SaaS foundation only. Use fictional names, test email addresses and synthetic organization data. Clinical operations, billing, subscriptions and the patient portal are not enabled.

## GitHub status

The existing `feat/saas-foundation` branch was pushed to `subserom/clinicos`, preserving foundation commit `77ccc0d92fc3939612cd77f69304a70e64c1f5bf`. No code was merged into `main`.

With explicit user authorization, an empty `main` baseline was created at `36abfbfd7002a735183d50dd1bb70f35115862de` and pushed. It contains no files. That baseline was merged into the feature branch at `4352cbe029178f906e3b3eac8b149b35720b512f` using an unrelated-history merge. The application source tree was verified unchanged, and the original foundation commit remains an ancestor. No application code was merged into `main`. The repository default-branch setting was not changed.

Git push works through the existing Git proxy. GitHub API requests to `api.github.com` are blocked by the environment's outbound policy. An additive domain requirement has been saved to the environment draft; saving the draft does not apply or publish it. After the user applies the network setting, verify API authentication and repository permissions before creating the PR. Do not request or paste token values in chat.

Until API access is active, the user can [open the GitHub PR form with main as the base and feat/saas-foundation as the head](https://github.com/subserom/clinicos/compare/main...feat/saas-foundation?expand=1). This is a creation form, not an existing PR URL; no PR has been created by the task yet. Use the title “Review ClinicOS SaaS foundation,” summarize the implemented foundation and the 20 API/unit + 4 browser tests, and leave merging to an explicit review decision.

## Current cloud review runtime

- PostgreSQL runs in the restored `clinicos-db` container, published only on `127.0.0.1:5432`.
- Review data lives in the separate `clinicos_review_demo` database. It contains two seeded synthetic organizations and test accounts created by browser checks. It is separate from the integration-test database.
- API listens on loopback port 4000. Next listens on loopback port 3000 and proxies `/api` to the API.
- The root `.env.local` is ignored by Git, mode 0600, and contains local development configuration and an unprinted generated demo password. It is not a production secret or a committed file.
- Health was verified through the Next proxy. These live processes must restart after environment restoration; a published filesystem does not preserve running servers.

There is **no public preview URL**. No hosting connection, deployable cloud identity or authorized ingress/port-forwarding tool is configured. A loopback address in the cloud is not reachable from your laptop or phone.

If you have the cloud environment's shared desktop/browser, navigate inside that environment to `http://localhost:3000`. Otherwise use the local-computer procedure below, or configure an authorized preview host with HTTPS and managed PostgreSQL. Do not expose the current development ports publicly.

### Restarting the existing cloud runtime

Use the existing checkout; do not create a worktree unless explicitly requested. Retain `.env.local` without printing its contents. Start the existing named database container (do not reset its volume), check readiness, then run from `/workspace/clinicos`:

```sh
docker start clinicos-db
docker exec clinicos-db pg_isready -U clinicos
node --env-file=.env.local scripts/migrate.mjs
```

Start the following in two separate terminal sessions. Confirm the ports are not already occupied by a healthy existing review instance first:

```sh
node --env-file=.env.local apps/api/dist/apps/api/src/main.js
```

```sh
node --env-file=.env.local node_modules/next/dist/bin/next start apps/web --hostname 127.0.0.1
```

Use `npm run db:generate` and `npm run build` after dependency or source changes. Verify readiness with `curl -fsS http://localhost:3000/api/health` from inside the environment; this is an internal check, not a public preview link.

## Run in a browser on your own computer

Install Node 24, Git and either Docker or PostgreSQL 17. Using existing GitHub access, clone the feature branch:

```sh
git clone --branch feat/saas-foundation https://github.com/subserom/clinicos.git
cd clinicos
cp .env.example .env
npm ci
docker compose up -d db
npm run db:generate
npm run db:migrate
npm run dev
```

Now open `http://localhost:3000` in a browser **on that same computer**. The sample database password is local-development-only; use no production credentials or real medical data. If ports are already occupied, resolve the conflict rather than exposing additional public ports.

## Manual acceptance walkthrough

1. Select **Create an organization / إنشاء مؤسسة**. Enter a fictional name, a test email, a unique test password of at least 12 characters, an organization name and first branch name. There is no default login needed.
2. Confirm that the overview reflects your newly persisted organization. Clinical and financial metrics should be marked unavailable rather than populated with fake activity.
3. Add a branch. Reload and confirm it remains present; switch the branch filter.
4. Open Roles and create a restricted role, or use Receptionist. Invite a test colleague from Team, selecting a single-branch scope. Share the one-time token privately, outside URLs or analytics.
5. In an incognito/second browser session, choose **Join with an invitation / الانضمام بدعوة**. Create the matching email account and accept the invitation. Confirm only assigned branches are visible and administrative actions are absent.
6. As the owner, suspend that colleague. Reload the colleague's session and confirm workspace access has been removed. Restore access if desired.
7. Switch Arabic/English, confirm RTL/LTR and inspect mobile navigation, scrolling and logout.
8. Inspect the administrative audit as an authorized owner/auditor. Verify that it contains administrative events, not passwords, invitation tokens or clinical content.

## Automated checks

Revalidated on 2026-11-05 in the restored cloud environment:

| Check                                 | Result                         |
| ------------------------------------- | ------------------------------ |
| Prisma generation and test migrations | Passed                         |
| Unit/API integration                  | 20 passed                      |
| Strict API/web/tools types            | Passed                         |
| API and Next production builds        | Passed                         |
| Desktop/mobile browser acceptance     | 4 passed                       |
| Health through same-origin web proxy  | Passed                         |
| Synthetic review database             | Verified: clinicos_review_demo |

Desktop/mobile browser checks use the synthetic review database. To rerun integration tests locally, create a separate database ending in `_test`, set `TEST_DATABASE_URL` securely, then use `npm run db:migrate:test` and `npm test`. Run `CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e` inside this cloud environment while the review servers are running.

## What public hosting still needs

An authorized hosting account/project, a confirmed HTTPS preview hostname, a private managed PostgreSQL database and secure environment-variable bindings are needed. Configure `APP_ORIGIN` to the exact HTTPS origin and `COOKIE_SECURE=true`, keep the API/database private, and add access protection for the review environment. No paid resources, production secrets or third-party tunneling services have been introduced. See DEPLOYMENT.md for the full pathway and SECURITY.md for production release gates.

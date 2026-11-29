ClinicOS secretary invitations in settings and current Codespace startup: [CLINIC_SECRETARIES.md](docs/CLINIC_SECRETARIES.md).

Native system pairing, clinical referrals, approved lab results and prescription checkout: [SYSTEM_CONNECTIONS.md](docs/SYSTEM_CONNECTIONS.md).

Historical pharmacy invoice reconciliation, preservation rules and verification: [PHARMACY_RECONCILIATION.md](docs/PHARMACY_RECONCILIATION.md).

Current V1 hardening, storage configuration, complete verification and demo/production gates: [CLINICOS_V1_HARDENING.md](docs/CLINICOS_V1_HARDENING.md).

ClinicOS cash/activity reports, safe CSV and personal result notifications: [CLINIC_REPORTS_NOTIFICATIONS.md](docs/CLINIC_REPORTS_NOTIFICATIONS.md).

Structured prescriptions, protected clinical orders/results and printing: [CLINICAL_DOCUMENTS.md](docs/CLINICAL_DOCUMENTS.md).

Current finalization baseline and verification: [CLINICOS_FINALIZATION.md](docs/CLINICOS_FINALIZATION.md) — `feat/clinicos-finalization` (2026-11-13). Earlier delivery documents retain their historical scope and counts.

جدول المراجعين والتسجيل والمواعيد والشريط الموحد: [RECEPTION_SCHEDULE.md](docs/RECEPTION_SCHEDULE.md).

ملاحظات الواجهات المشتركة، تصدير البيانات وشاشات الانتظار: [ALL_SYSTEMS_NOTES.md](docs/ALL_SYSTEMS_NOTES.md).

واجهات الصيدلية والمختبرات: [التشغيل والصلاحيات وحدود المرحلة](docs/SPECIALIST_WORKSPACES.md).

# ClinicOS

Current cross-system functional completion (linking deferred): [SYSTEMS_COMPLETION.md](docs/SYSTEMS_COMPLETION.md).

Doctor first-clinic setup, comprehensive/separate sites and atomic splitting: [CLINIC_SITES.md](docs/CLINIC_SITES.md).

Current delivery and validation: [PLATFORM_REVIEW.md](docs/PLATFORM_REVIEW.md). Unified identity, system login and platform-owner subscription/collection management: [PLATFORM_MANAGEMENT.md](docs/PLATFORM_MANAGEMENT.md).

Arabic-first, English-capable healthcare SaaS with PostgreSQL persistence, authentication, scoped organizations/branches, staff roles and platform client administration. The operational clinic workspace at `/clinic` implements patient registration, numbered daily queues, medical drafts/completed visits, prescriptions, accounts/payroll and consumable inventory. This is a development version for synthetic information.

For the supplied implementation guide, new screens, authorization, updating a Codespace and current limits, see [docs/CLINIC_WORKFLOWS.md](docs/CLINIC_WORKFLOWS.md).

For earlier browser-based review and GitHub/preview status, see [docs/REVIEW.md](docs/REVIEW.md).

The admin-only [doctor workspace preview](docs/DOCTOR_PREVIEW.md) is available at `/doctor-preview`, with clearly labeled synthetic data and disabled clinical actions.

Temporary private-development **دخول كمطوّر** setup, safeguards and pre-launch removal steps are in [docs/DEVELOPER_LOGIN.md](docs/DEVELOPER_LOGIN.md). It is disabled by default, cannot run in production, and is separate from the [Codespaces Origin fix](docs/CODESPACES_ORIGIN.md).

Current username/password flow and synthetic admin setup: [USERNAME_LOGIN.md](docs/USERNAME_LOGIN.md). The public system selector, redesigned Arabic-first sign-in screen, invitation entry and account-provisioning policy are documented in [SIGN_IN.md](docs/SIGN_IN.md).

Platform administrators can [add doctor/practice and medical-complex clients](docs/CLIENT_ONBOARDING.md), supplying usernames, passwords and doctor specialties. Each client receives a separate organization and tenant-owner account.

## Quick start

For a fresh Codespace with missing `.env`/database settings and installed dependencies, run `npm run demo:setup`. It prepares a private local synthetic database and applies migrations without deleting data or changing accounts. Then initialize a missing synthetic administrator with `npm run demo:admin` (hidden password prompt) and run `npm run dev`. See [the fresh-Codespace troubleshooting steps](docs/CLINIC_WORKFLOWS.md#fresh-codespace-with-missing-database-configuration).

Use the existing checkout. Each Codex task is already isolated; do not create a Git worktree unless explicitly requested.

Requirements: Node 22.12+ (validated with Node 24), npm, PostgreSQL 17. Docker is optional for developers; customers use a browser only.

```sh
cd /workspace/clinicos # or your checkout location
cp .env.example .env  # only if .env does not already exist
npm ci
docker compose up -d db  # optional: use an existing local PostgreSQL instead
npm run db:generate
npm run db:migrate
npm run dev
```

Open the web server on port 3000. The first screen is the system selector; choose ClinicOS or “تسجيل الدخول” to open `/login` and sign in with a provisioned username/password (4–12 characters). Only a platform administrator can create customer organizations and their initial accounts through Platform → Clients. Public customer self-registration is disabled. For an isolated synthetic review database, initialize the administrator using the hidden password prompt above; no passwords are hardcoded. API runs on private loopback port 4000 and is proxied by Next at `/api`. Database readiness: `GET /api/health`. OpenAPI explorer is available on the private API at `/api/docs`; request-body contracts and authorization details are in [docs/API.md](docs/API.md).

### Foundation workflow

1. Sign in with an administrator-provisioned account → organization overview; the counts come from your actual authorized database records.
2. Branches → add a branch. Reload to verify persistence.
3. Roles → create a role from the permission catalog, or use a protected built-in role.
4. Team → generate an invitation with organization-wide or branch-specific access. Copy the token and share it privately; email delivery is not implemented.
5. In a separate browser/session, choose “Join with an invitation” (`/join`) to create a staff account and accept the token. Existing users can sign in and accept a token from “Join a workspace” (or the empty-workspace view). Tokens are username-bound, expire after 7 days and are single-use.
6. Suspensions revoke organization access immediately on the next request. The owner cannot be suspended.
7. Switch language from the header. Switch organizations/authorized branches using the selectors. Settings stores name, language, currency and IANA timezone per organization.

### Tests and build

Create an isolated PostgreSQL database named `clinicos_test` (for example `docker compose exec db createdb -U clinicos clinicos_test`). Integration tests refuse a database without `_test` at the end of its name. Set `TEST_DATABASE_URL` in `.env` or the process environment.

```sh
npm run db:migrate:test # reads TEST_DATABASE_URL from .env and refuses non-test databases
npm run typecheck
npm test
npm run build
```

For browser tests, start the built API and web application in separate terminals (`npm run start -w @clinicos/api`, `npm run start -w @clinicos/web`), then:

```sh
npx playwright install chromium
npm run test:e2e
# Managed cloud already has Chromium:
CHROMIUM_PATH=/usr/bin/chromium npm run test:e2e
```

The browser tests provision synthetic clients through the administrator endpoint in the database used by the running API. Set DATABASE_URL for the browser-test process to that same disposable database, whose name must end in `_demo` or `_test`. CI config supplies an isolated PostgreSQL service and runs the real API, builds and desktop/mobile flows.

The V1 journey additionally runs on an iPad Mini viewport. The fresh-migration test creates and drops **only its own randomly named local `_test` database**; the test database role needs local `CREATEDB` for this check. Do not grant that capability to a production application role.

### Private attachments and synthetic V1 demo

New ordinary clinical attachments store metadata/checksum in PostgreSQL and bytes in a private local directory during development. Production requires the S3 adapter and a private bucket; configure `ATTACHMENT_*` using `.env.example` and [the storage runbook](docs/CLINICOS_V1_HARDENING.md#storage-and-failure-consistency). Existing Base64 attachments remain readable; nothing is deleted or bulk migrated. The 18,000-byte limit and protected download routes remain. Restricted psychiatric file attachments remain deferred.

`npm run demo:v1` requires `NODE_ENV=development`, `DEMO_SEED=true`, a local database ending `_demo`, and a caller-supplied `DEMO_PASSWORD` of 4–12 characters. It creates `v1.demo.owner` and a clearly named synthetic clinic with a specialty visit, partial receipt and expense payment. It never prints the password or changes existing accounts. A completed seed is safe to rerun; an incomplete synthetic seed is reported for inspection. Use `npm run demo:specialties` for the existing 18 specialty previews. These commands are for isolated synthetic databases only.

### Migrations and the cloud environment

Schema: `prisma/schema.prisma`. Version-controlled SQL: `prisma/migrations/*/migration.sql`. **The canonical apply command is `npm run db:migrate`**, using `scripts/migrate.mjs`: one transaction, PostgreSQL advisory lock, SHA-256 checksums and a `clinicos_migrations` history table. It is safe to rerun and refuses edited applied migrations. Do not use `prisma migrate deploy/dev/db push` on these databases; Prisma's own migration history is separate.

Prisma's native artifact domain was unavailable in this managed environment. The runtime uses Prisma's stable JavaScript query engine + official PostgreSQL adapter. CLI generation/validation/diff uses the opt-in JavaScript schema engine in `prisma.config.ts`, pinned to 6.19.3. That schema-engine path is experimental: its migration apply failed on PostgreSQL `name` type deserialization here, so it is **not** used to apply migrations. SQL generated by `prisma migrate diff` was reviewed and applied using the transaction runner above. See [docs/DECISIONS.md](docs/DECISIONS.md). No checksum or TLS verification was disabled and no extra network domain is currently required.

After schema changes: generate a new SQL migration with `npx prisma migrate diff --from-migrations ...` only if supported by your tooling, or use an isolated previous-schema database and `--from-url`/`--to-schema-datamodel`. Review constraints and custom SQL, then apply with the canonical runner. Never edit applied migrations. Regenerate the client and add integrity/isolation tests.

### Synthetic demonstration data

Use a separate database ending in `_demo`, apply migrations to it, then set `DEMO_SEED=true`, `DEMO_PASSWORD` (4–12 characters, entered privately), and run `npm run db:seed`. It creates two synthetic organizations (solo clinic and multispecialty center), branches, owners and one branch-scoped receptionist. Repeating the seed preserves existing demo accounts. Usernames: `solo.owner`, `center.owner`, `receptionist`. Password is the one you supplied; nothing is printed or committed. This seed creates organization/account fixtures only; enter synthetic clinical and financial records through the existing workspaces.

### Platform access

An operator with database access may set `PLATFORM_ADMIN_BOOTSTRAP=true` and run `npm run platform:grant -- account_name` (append `--revoke` to remove access). This grants platform metadata administration and client provisioning; it does not add tenant memberships or expose clinical records. There is no public API to grant this flag.

## Project map

- `apps/api`: NestJS controllers, validated services, authorization and database client.
- `apps/web`: Next.js responsive workspace and Arabic/English navigation/forms.
- `packages/contracts`, `packages/localization`: shared Zod schemas, response types, dictionaries.
- `prisma`, `scripts`: schema, versioned SQL, guarded synthetic seed and migration/operator tools.
- `tests`: credential/contract checks, real database access-control integration tests, Playwright flows.
- `docs`: [PRD](docs/PRD.md), [architecture](docs/ARCHITECTURE.md), [database](docs/DATABASE.md), [modules](docs/MODULES.md), [permissions](docs/PERMISSIONS.md), [security](docs/SECURITY.md), [roadmap](docs/ROADMAP.md), [deployment](docs/DEPLOYMENT.md), [validation](docs/VALIDATION.md).

## Remaining work

Password recovery, email verification/delivery, MFA, staff profile editing and ownership transfer; clinical expansion and interoperability; refunds and ledger reversals; large private files; advanced modules and patient portal. Backup restoration and production security/legal reviews remain required. The feature branch has been pushed to GitHub; PR prerequisites and browser access are documented in REVIEW.md. No public deployment or environment publication was performed by this review task.

ClinicOS+ uses the [medical-complex workspace](docs/CLINICOS_PLUS.md) with shared reception, scoped doctor/department workspaces and the nine management screens.

Each product has a [dedicated system login page](docs/SYSTEM_LOGINS.md), sharing the existing authentication, session and tenant authorization services.

Dynamic Medical Forms Engine v1: [data model, API, permissions and migration notes](docs/DYNAMIC_MEDICAL_FORMS.md).

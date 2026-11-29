# ClinicOS implementation guide delivery

Current baseline: [CLINICOS_FINALIZATION.md](CLINICOS_FINALIZATION.md). This document retains the original guide delivery history; the reception and export updates below supersede the earlier limits.

This increment implements the operational scope of the supplied **ClinicOS_Implementation_Guide.pdf** (18 pages) inside the existing Next.js/NestJS application. Pages 2–9 are the visual reference; pages 13–17 define behavior. Written rules take priority over illustrative screenshots. No separate application, hosting service, paid infrastructure or production secret is introduced.

## Open the application

Use the existing username/password login. An organization owner or authorized doctor can choose **فتح مساحة العيادة / Open clinic workspace**, or open `/clinic` on the same private browser address. A platform administrator without a tenant membership retains platform administration and can provision client accounts; platform administration does not confer medical access. The admin-only `/doctor-preview` remains a separate, explicitly fictional design preview.

In an existing Codespace, stop the old development process and update from the repository root:

```sh
git fetch origin
git switch feat/clinic-workflows
git pull --ff-only origin feat/clinic-workflows
npm run db:generate
npm run db:migrate
npm run dev
```

Preserve the existing `.env` selecting the synthetic demo database and keep forwarded port 3000 private. Do not reset the administrator, recreate the database, or reseed existing accounts. Migration `202611070001_clinic_workflows` is additive and uses the existing canonical migration runner. Nothing is merged into main or published by these commands.

### Fresh Codespace with missing database configuration

If `DATABASE_URL` is undefined, `POSTGRES_PASSWORD` is missing, or PostgreSQL has not been started, run `npm run demo:setup`. It prepares an ignored mode-600 `.env`, generates a random local database credential only for a new database volume, starts PostgreSQL on private loopback, waits for readiness, creates the selected `_demo` database if absent, regenerates Prisma and runs the canonical additive migrations. Existing configured demo credentials/settings and all accounts/data are preserved. Production, remote databases, ordinary database names and unknown credentials on an existing data volume are refused. Errors never dump connection URLs or passwords.

This command does not create or reset application accounts. For a genuinely new synthetic database, initialize `hasn` with `npm run demo:admin` (hidden password prompt), then `npm run dev`. An existing Codespace's PostgreSQL data is not transferred into a newly created Codespace by cloning Git. Keep the browser's forwarded port 3000 private.

## Screens and workflows

| Guide area        | Implemented behavior                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Overview          | Persisted counts of today's bookings, arrived waiting patients, completed visits and newly registered patients. Actual longest waiting duration, draft/follow-up actions, cancellations separately from no-shows, nearest bookable day, 1/7/30-day completed visits and unique patients, prior-period completed count, all-time patient files, actual payment chart and independently calculated month-to-date receipts. Baghdad clock updates every minute. |
| Workspace         | Collapsible arrived/current queue, fixed patient identity/age/file banner, separate unknown/no-known/known allergy states, chronic conditions/current medicines, prior completed visit in an overlay preserving the current draft. Reason, examination, diagnosis, treatment plan, prescription, follow-up period/date and consumable selection. Debounced autosave, timestamp, explicit failure state, manual retry and optimistic version conflicts.       |
| Patients          | Contact registration/editing, family/shared-phone support with possible-duplicate warnings, clinic-specific file numbers, search by name/phone/file, selected-date and all-patients filters. Completed visit count always includes all dates. Authorized medical history, prescriptions and private attachments; reception gets contact and scheduling projections only.                                                                                     |
| Daily queue       | Scheduled Baghdad-local appointment time or daily sequential number via the reception form; ten rows per schedule page. Legacy day/number queue APIs remain supported. Transactional allocation per clinic/day; independent current patient, next arrived patient and next booking number. Book, arrive, cancel, mark absent, walk in, start selected patient or call next. Default late priority selects smallest arrived number; optional arrival-order priority. One active consultation per clinic and one active booking per patient/day.                           |
| Visits            | Search and date/draft/completed filters, one row per consultation, reopen the same draft, immutable completed clinical content with appended physician/name/time corrections, prescription preview/printing. Repeated completion returns the completed result without another stock deduction or follow-up.                                                                                                                                                  |
| Revenue           | Service-fee snapshots, discounts, partial receipts, payment methods, all-time patient balances and printable receipt. Cash reports use receipt date rather than consultation date. Idempotency keys reject conflicting retries and avoid duplicate receipts.                                                                                                                                                                                                 |
| Expenses/payroll  | Categories for rent, electricity, generator, internet, maintenance/reusable tools, medicines, supplies and other expenses. Due amount/date, partial payments and remaining liabilities. One employee/month salary liability per clinic; paying it updates the same expense ledger, not a second expense. Cash net is receipts minus actual expense payments in the period.                                                                                   |
| Inventory         | Purchase batches with quantity, unit cost, optional expiry and low-stock threshold. Purchases create the expense and optional payment atomically. Completion deducts only explicitly selected in-clinic consumables and snapshots their cost. External prescriptions do not deduct stock. Consumption is analytic cost and is not subtracted from cash a second time. Expired/insufficient stock rolls the entire completion back.                           |
| Settings/security | Clinic doctor/specialty/address/phone/logo, workdays and reception hours, holidays, daily capacity, late priority, services/prices and print footer. Existing organization administration handles institution names, staff invitations, role assignments and audit. Personal password change verifies the current password and revokes every session.                                                                                                        |

## Authorization and data boundaries

Every clinical route is under `/api/organizations/:organizationId/clinic/:branchId` and checks a live session, active membership, assigned branch and permission on the server. Request-supplied roles, tenant IDs or hidden menu state never determine access. Composite foreign keys keep related patients, queues, visits, inventory and ledgers in the same clinic.

New permissions are `patients.manage`, `queue.manage`, `clinical.manage` and `finance.manage`. Existing owners receive these operational permissions through the migration. Existing Receptionists gain registration/queue permissions only. The Doctor system role includes clinical, registration, queue, financial and branch settings access. Existing custom roles are unchanged. Platform administrators gain no tenant memberships.

The secretary cannot read/write diagnoses, health history, prescriptions, medical attachments, clinical drafts, prices/settings or accounts. Follow-up requests expose patient contact identity and requested scheduling period/day only. Doctors should put scheduling information only in the dedicated follow-up-period field.

Normal HttpOnly revocable sessions, JSON/custom-header CSRF checks and existing production Origin enforcement remain. The previously authorized development-only Origin behavior is unchanged. Clinical payloads have a bounded 128 KB JSON limit; foundation endpoints retain 32 KB. Audit records contain actor/action/record references, never medical text, files or passwords. Completed clinical content and corrections/payment records have database immutability triggers in addition to API controls.

## Calendar, money and retry semantics

All day/month boundaries use `Asia/Baghdad`; dates are strict `YYYY-MM-DD`, and cash is integer Iraqi dinars. Historical receipt dates are manually entered by authorized financial users and remain distinguishable from the server-recorded creation timestamp. Service changes affect new consultations only. Visit fees are stored at start and remain unchanged after completion.

Branch row locks serialize number allocation, capacity checks, starting/completing visits, receipts and expense payments. Completion, queue status, material costs, stock deductions, follow-up creation and audit are one transaction. Already-completed retries cause no additional effects. Payment/expense keys return the original successful operation or reject a mismatched body. Repeating a purchase key returns a conflict and never makes another purchase. A failed save retains the local draft and blocks navigation until a save succeeds or the user explicitly reloads the saved version.

Patient/visit lists and financial ledgers are paginated at 50; the reception schedule is paginated at 10. Cash totals and debts aggregate the complete clinic data independently of the visible ledger page. Queue is bounded by daily capacity, and patient history/attachments, consumable choices, pending follow-ups and staff dropdowns have explicit response bounds (100 or 200); large-scale archival and large-clinic search remain later work; owner JSON export is available as described below.

## Verification and current limits

The tests use isolated synthetic `_test`/`_demo` databases. Browser fixtures create random accounts and fictional patients; no real patient information is used. API tests cover tenant/branch and role denial, revocation, concurrent file/queue allocation, late priority, stale drafts, rollback, completed-record protection, partial payments across two receipt dates, salary retry protection, historical counts 12→13, preserved service prices, holidays/capacity, expired stock, attachment privacy and password/session revocation. Browser checks cover secretary registration/arrival, physician autosave/reload/network-failure recovery, completion/consumption, corrections, prescription/receipt previews, billing, historical review and desktop/mobile layout.

```sh
npm run db:migrate:test
npm run typecheck
npm test
npm run build
# Start the app with the synthetic review database, then:
CHROMIUM_PATH=/usr/bin/chromium node --env-file=.env.local node_modules/@playwright/test/cli.js test
```

Private attachments currently accept PDF/PNG/JPEG up to 18 KB, stored in PostgreSQL with MIME/signature validation and authenticated download. Logos accept small inline PNG/JPEG. Inventory uses whole units; use appropriately defined consumable units. Refunds, ledger reversals, bulk imports, larger private object storage, external notifications, drug catalogs and electronic prescription delivery are not introduced. The later owner-scoped JSON export is implemented; see [ALL_SYSTEMS_NOTES.md](ALL_SYSTEMS_NOTES.md). This remains a development version: production hosting, backup restoration, legal review and production hardening remain separate work. Updating the user's running Codespace still requires the pull/migration/restart commands above.

Historical verification for the original guide increment in the isolated Codex review runtime: 77 unit/API tests, all 14 desktop/mobile browser tests, strict type checking, repeat migration application and both production builds passed. The final clinic browser rerun also verifies password change/session revocation and edits typed during a delayed navigation save. A pg/Prisma adapter deprecation warning was emitted during database concurrency tests; all transactional assertions passed. No production deployment, environment publication or merge was performed.

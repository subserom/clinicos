# ClinicOS V1 — hardening and verification

Final verification: 2026-11-13 UTC / 2026-11-14 Asia/Baghdad. Repository `subserom/clinicos`, branch
`feat/clinicos-finalization`, starting at **`95350d8`**. Synthetic local development
and test databases only. No merge, force push, production deployment or real
patient-data access. Password policy remains **4–12**.

## Review since branch creation

| Existing increment                             | Review evidence and preserved behavior                                                                                                                                                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `6468632`, `b657c24` foundation merge/baseline | Original histories remain ancestors; current checkout was clean at `95350d8`. No reset/rebase or replacement checkout. Existing users, memberships, subscriptions and receipts remain.                                                         |
| `c2b0402` medical forms                        | Strict contracts, immutable published versions, assignment scopes, answer snapshots and legacy Visit synchronization retained.                                                                                                                 |
| `a1aa2cc` dynamic doctor workspace             | Shared renderer, autosave/retry/version conflict, server-confirmed restoration, settings template editor and doctor preference retained.                                                                                                       |
| `6e6f5ce` specialties                          | 18 built-in templates in ten groups, safe specialized widgets and psychiatric gates retained; no automated diagnosis/dose decisions.                                                                                                           |
| `5c4668e` clinical documents                   | Structured prescriptions, immutable originals/corrections, ordinary attachment linking, manual dispatch and late results retained.                                                                                                             |
| `95350d8` reports/notifications                | Cash recognition, patient cohorts, result-event notifications, personal state and safe scoped CSV retained; missing requested coverage is explicit below. Its commit title repeats the previous title, so this table describes actual content. |

Reviewed the API, contracts, Prisma/SQL constraints, browser components and tests
for these increments. Historical documents retain their original delivery counts.
Only conflicting current architecture/security wording and malformed API table
formatting were corrected.

## What changed in this step

- Extracted attachment lifecycle, billing mutations, overview/finance projection
  and patient contact projection from `clinic-service.ts` without changing the
  controller signatures, transaction locks or authorization. Extracted visit
  list, material-consumption UI and completed-visit corrections from the two
  large doctor workspace files. Existing form/document modules stay shared.
- Added `AttachmentStorage`, private local development storage and an official
  AWS SDK S3-compatible adapter. New bytes leave PostgreSQL; old Base64 stays.
- Added branch/outcome activity metadata, scoped activity at the new clinic,
  template, prescription/order/result, notification-state, export and file events.
- Preserved portable owner JSON exports: they read object-backed bytes through
  the same scoped download service, while database Base64 remains NULL. A missing
  object fails the export instead of producing a silently incomplete backup.
- Improved ClinicOS small light-theme text contrast and visible keyboard focus.
  Screen changes reset scrolling so a previous editor's position cannot hide
  the next screen title behind the sticky masthead. Cairo, green palette,
  Lucide, RTL and all four appearance combinations remain.
- Added file failure/acknowledgement/retry and isolation checks, a fresh-database
  migration roundtrip, a real SDK signed-protocol test, a complete three-device
  browser journey and a guarded synthetic V1 demo seed.

**No function, page, icon, stylesheet, historical document or existing data was
deleted.** The old inline service/component bodies were moved to the named new
files and replaced by delegates/imports. Removed imports were unused after that
move. No PharmaOS/LabOS/ClinicOS+ feature was added. Shared attachment/billing
delegates keep their existing shared route compatibility; the small clinic CSS
readability fix also affects the legacy shared clinic shell. Sibling-system
regression tests remain part of the complete suite.

## Storage and failure consistency

```mermaid
erDiagram
  Patient ||--o{ ClinicalAttachment : owns
  Branch ||--o{ ClinicalAttachment : scopes
  Organization ||--o{ AuditLog : records
  ClinicalAttachment {
    uuid id
    uuid organizationId
    uuid branchId
    uuid patientId
    string filename
    string mime
    string storageKind
    string storageKey
    int byteSize
    string sha256
    uuid requestKey
    string contentBase64
  }
  AuditLog {
    uuid organizationId
    uuid branchId
    uuid actorId
    string action
    string targetId
    string outcome
    datetime createdAt
  }
```

`contentBase64` is nullable for new objects; it remains populated for legacy
rows. `storageKind=legacy` is the default on existing rows. `storageKey`, size,
checksum and request key are absent on legacy rows. SQL checks reject mixed or
incomplete new metadata. Unique object keys and `(branchId,requestKey)` constrain
new uploads. Original patient/branch relations remain intact.

Configuration is in `.env.example`:

| Setting                                              | Behavior                                                                                                                                                              |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ATTACHMENT_STORAGE=local`                           | Development/test only. Production refuses local reads/writes for new local objects.                                                                                   |
| `ATTACHMENT_LOCAL_ROOT`                              | Optional absolute private persistent directory; default repository `.data/attachments`, ignored by Git. Never `public`. Keep it with the development database backup. |
| `ATTACHMENT_STORAGE=s3`                              | Requires bucket/region; credentials use the SDK default provider chain (prefer workload IAM).                                                                         |
| `ATTACHMENT_S3_BUCKET`, `ATTACHMENT_S3_REGION`       | Private target bucket and signing region.                                                                                                                             |
| `ATTACHMENT_S3_ENDPOINT`, `ATTACHMENT_S3_PATH_STYLE` | Optional credential-free HTTPS S3-compatible endpoint and path-style mode.                                                                                            |
| `ATTACHMENT_S3_KMS_KEY`                              | Optional KMS encryption; otherwise AES256 server-side encryption.                                                                                                     |

Ordinary files remain bounded at **18,000 decoded bytes**, PDF/PNG/JPEG only.
The API checks filename controls, path separators, bidi overrides, hidden/path
segments, extension/MIME consistency and magic signature. Object keys consist
of four UUIDs; client filenames never become paths. Local writes are exclusive,
private files/directories and reject symlinked paths. S3 operations are signed,
private, encrypted and use conditional creation. Get streams are size-bounded.
Signature checks are **not antivirus/malware scanning**.

Lifecycle: authorize organization/branch/clinical permission and patient → write
bytes → read back and verify size/hash → atomically commit metadata plus audit.
On failure, a fresh database read must prove no row references the object before
cleanup deletes it. If commit acknowledgement is lost after commit, bytes remain
and the request-key retry finds the durable row. If the database cannot answer,
a private orphan may remain; preserving a possibly committed file takes priority.
An orphan reconciler is a production follow-up, not a destructive cleanup script
in this delivery. No metadata is intentionally committed before verified bytes.

Both existing download forms (binary and `?format=json`) recheck current scope,
patient and clinical access before retrieving old/new bytes. New object size/hash
is checked again. The JSON transport still carries bounded Base64 for existing
clients; **new database rows do not store it**. No public URLs or presigned links.
S3 lifecycle deletion/credential failures can make a previously stored object
unavailable; API returns 503 instead of wrong bytes. Backup/retention policy must
coordinate PostgreSQL and objects. Any rollback must retain a storage-aware reader:
older application code cannot read new metadata-only rows. Do not drop the new
columns or delete objects as a rollback procedure.

Psychiatric visit/result attachments remain deferred. Restricted text results
stay in their protected order records; the existing additional read/write,
print/export and branch checks remain. No restricted file storage is claimed.

### Provider verification limit

The real AWS SDK successfully exercises signed PUT/GET/DELETE, encryption and
oversize rejection against a **local HTTP protocol stub with synthetic keys**.
The production factory rejects HTTP endpoints. A blank optional endpoint from `.env` is normalized to the SDK default, with a regression test; passing an empty string directly to the SDK otherwise creates an invalid URL provider. No live S3 provider/credentials
are configured in this environment, so actual IAM, TLS, conditional-write/SSE
compatibility, persistence, backup restore and failure recovery at a provider
were **not verified**. Configure and validate those before production.

## Activity privacy and coverage

New scoped activity contains organization, branch, actor, action, target, outcome
and UTC timestamp. Tests inspect successful order creation/edit/result events and
attachment upload/download success/failure. The activity table has no clinical
text/snapshot payload; filenames, prescription/result/note contents, passwords,
provider exceptions and tokens are excluded. Its existing append-only trigger
remains. Historical activity gets nullable branch and default success; no actor,
action, target or timestamp was rewritten.

`ClinicalOrderEvent` and prescription/form revisions are **separate protected
clinical history** and intentionally preserve clinical snapshots. They are not
published to the administrative activity log. Organization-level events without
a single branch may retain NULL. Durable logging of every rejected request and
centralized security alerting remain later operational work; `denied` is an
allowed outcome, not a claim of universal denial instrumentation.

## Step-six requirement-by-requirement audit

Source: `clinic-reporting-core.ts`, `clinic-report-csv.ts`, `clinic-reports.ts`,
`clinic-notifications.ts`, report contracts/UI, existing queue/follow-up/accounts
screens and their integration/browser tests. No large report feature was added
under this stabilization task.

| #   | Requirement                                               | Actual status | Demo effect / evidence                                                                                              |
| --- | --------------------------------------------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------- |
| 1   | Receipts by actual `receivedOn`                           | Implemented   | Partial/idempotent receipts tested; registration/visit date does not recognize cash.                                |
| 2   | Paid expenses by `paidOn`                                 | Implemented   | Partial obligations/payments stay separate; Baghdad boundaries tested.                                              |
| 3   | Net receipts                                              | Implemented   | Receipt minus expense payments, not accounting profit.                                                              |
| 4   | Receivables as separate indicator                         | Implemented   | Current all-date/all-method balance, explicitly labeled.                                                            |
| 5   | Period and payment-method filter                          | Implemented   | Both cash-flow sides; does not filter visit cohort or current debt. Inclusive Baghdad dates.                        |
| 6   | Doctor filter                                             | Remaining     | No such report control/contract; cannot demonstrate per-doctor report slicing.                                      |
| 7   | Service filter                                            | Remaining     | Existing configured services are not a report dimension.                                                            |
| 8   | Visit-kind filter                                         | Remaining     | Not an implemented report filter.                                                                                   |
| 9   | Visit-status filter                                       | Remaining     | Reports use completed visits; no selectable draft/completed/cancelled report filter.                                |
| 10  | New/returning patients versus visits                      | Implemented   | First visible completed branch visit, distinct patient count versus repeated visits; date changes tested.           |
| 11  | Measured waiting time                                     | Implemented   | Arrival → start only with valid times; missing/reversed timing unavailable, not zero.                               |
| 12  | Follow-up report                                          | Partial       | Existing follow-up list/navigation works; no dedicated filtered/exportable analytical report.                       |
| 13  | Inventory report                                          | Partial       | Existing stock, consumption and low/expiry management remain; no combined filtered analytical inventory report/CSV. |
| 14  | Waiting alerts                                            | Partial       | Overview shows current wait/queue; no persistent per-user threshold waiting notification.                           |
| 15  | Receivable alerts                                         | Partial       | Current debt cards/ledger exist; no persistent per-user overdue notification rules.                                 |
| 16  | Notification only after actual result                     | Implemented   | Matched immutable event/result; draft/request/sent alone does not announce a result.                                |
| 17  | Per-user read/archive, no fetch duplicates                | Implemented   | Stable event IDs, independent personal state; refresh/reload/idempotency tested.                                    |
| 18  | Tenant/branch/psychiatric privacy                         | Implemented   | API, report, CSV, notification and linked visit paths enforce grants; reception administrative-only.                |
| 19  | CSV matches scope/filters and blocks formulas             | Implemented   | Same report dataset; formula-leading text escaped, real numbers preserved.                                          |
| 20  | Period-sensitive overview/trend and responsive appearance | Implemented   | Existing date/method changes and four-theme desktop/mobile tests; V1 adds tablet.                                   |

Coverage estimate for **this explicit 20-row report checklist**: 12 implemented,
4 partial, 4 remaining. Counting partial as half gives **70%**, not a medical
product-wide completeness claim. Core receipt/result demo works; advanced report
slicing and persistent waiting/debt alerts must be described as unavailable.

## Verification record

Local Node 24, Prisma 6.19.3, PostgreSQL, Next 16.4.5 and Chromium. Next production
artifacts are served locally for browser tests; the API runs against a separate
synthetic `_demo` database. Unit/API tests use `_test`. No production data.

| Check                                   | Actual final result                                                                                                                |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Dependency installation                 | Existing locked install retained; official `@aws-sdk/client-s3` 3.1169.0 installed/pinned with lockfile.                           |
| Prisma generate                         | Passed, Prisma 6.19.3.                                                                                                             |
| Canonical demo/test migrations          | All 21 migrations current; new storage/audit migration applied only locally.                                                       |
| Fresh migration roundtrip               | Passed as part of the full suite: create own empty database → apply all migrations → checksum-safe rerun → drop only own database. |
| `npm test` (unit/component/integration) | **306 passed, 0 failed**, 28 files, **65.44 seconds** on final source.                                                             |
| `npm run typecheck`                     | Passed for API, web and tools after final source changes.                                                                          |
| API build                               | Passed on final source; final directed API rebuild after the S3 configuration correction.                                          |
| Next production build                   | Passed; web source unchanged after that build, final browser run uses its stable restarted server.                                 |
| Complete Playwright                     | **65 passed, 0 failed, 0 skipped**, **11.4 minutes**; 32 desktop + 32 mobile + 1 tablet.                                           |
| Synthetic `demo:v1`                     | Passed; repeat run skipped without duplicate records or credential changes.                                                        |
| Visual/basic keyboard review            | 12 device/theme combinations + three keyboard reviews; no overflow, Cairo/RTL and heading visibility confirmed.                    |
| `git diff --check`                      | Passed.                                                                                                                            |
| Live S3 provider                        | **Not run**: provider configuration/credentials absent; local signed protocol stub and blank-default-endpoint regression passed.   |

Directed runs before the final complete run: storage/fresh migration **14/14**;
clinic/workflow/documents/reports **59/59**; attachment API **18/18**. The first
new browser journey run failed three test assertions because its fixture read
patient ID from the minimal visit projection instead of `queue.current.patient`;
the corrected three-device journey passed **3/3**. This was a test correction,
not removal of authorization or completion checks. The environment restarted
during an earlier full run (eight browser cases had completed, no suite result);
that interrupted run is **not counted as passed**. A later complete run returned
**64 passed, 1 failed (11.6 minutes)**: the mobile reception page could not hydrate
because Next was rebuilt while its old server remained running. Its trace shows
500/MIME failures for CSS/JavaScript/font assets. The build/server lifecycle was
corrected; no reception assertion or permission was weakened. The next run was
intentionally stopped after 21 passes (one interrupted, 43 not run) to include the
blank optional S3-endpoint fix. It is not a complete pass. Final results below
refer only to the final full run after all application fixes and server restart.

The end-to-end journey covers real login, first comprehensive clinic, real staff
signup/invitation acceptance, receptionist patient registration and arrival,
numbered queue, physician start, cardiology snapshot/autosave, physician-written
structured prescription, requested lab order, completion, late result and new
private attachment, result notification without duplicates, partial receipt and
expense, report/CSV reconciliation, cross-branch/secretary denial and logout.
Existing cases additionally cover other tenant/no-permission roles, all specialty
groups, mental-health restrictions, old prescription printing, old/new file
download, two-tab conflicts, offline retry, settings, waiting screen and sibling
systems. The migration roundtrip creates **only its own** random local database,
applies every versioned migration, reruns checksums and drops that database.

## Visual and accessibility review

Desktop 1280px, iPhone 13 and iPad Mini viewports. Review includes overview,
workspace, prescription/print, orders/results, reports, notification, reception,
settings and waiting display through browser journeys and screenshots. Cairo
font family and RTL are checked in the browser; existing Lucide/icon components
and appearance toggles are reused. Light/dark and glass/glass-dark retain saved
preferences across reload/navigation.

Measured after the change: muted text is **5.99:1** on the light panel and **5.12:1** on the light sidebar; dark muted/sidebar is **6.54:1**. Twelve device/theme combinations had no page overflow and their heading stayed below the masthead; all three keyboard reviews reached a visible button with a solid focus outline and opened Reports with Enter.

Small light-theme text previously used `#6d796d` (4.48:1 on `#fffdf8`, 3.84:1 on
`#e6eee1`); ClinicOS now uses a darker muted green. Identity/logout labels used
the border color (~1.21:1 on the light sidebar) and now use readable text. Basic
focus outlines and keyboard form submission are verified. Automated responsive
checks reject page-wide horizontal overflow. This is **not a WCAG certification**;
a full screen-reader/modal-focus and real-device accessibility audit remains.

Images: `/workspace/clinicos-review/v1-hardening`, with preserved earlier overview
images labeled `before-*`, current desktop/mobile/tablet images and a PNG-only
review archive. Earlier images use different synthetic datasets/time, so amounts
are not a pixel regression baseline. The actual code/flow comparison is below. Committed samples: [desktop](review/clinicos-v1/desktop-light.png), [mobile](review/clinicos-v1/mobile-dark.png), [tablet/glass](review/clinicos-v1/tablet-glass.png), [report](review/clinicos-v1/desktop-report.png), [earlier desktop](review/clinicos-v1/before-desktop.png).

## Before / after

| Area                   | Before `95350d8`                                                                       | After V1 hardening                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| File storage           | Base64 bytes in PostgreSQL                                                             | New private objects plus metadata/checksum; old bytes untouched/readable.                                               |
| Failed upload          | One database-only write                                                                | Write/verify/commit, safe cleanup/retry and lost-ack handling.                                                          |
| Activity scope         | Organization/actor/action/target/time                                                  | Explicit branch/outcome on new scoped events; no clinical payload.                                                      |
| Large files            | `clinic-service.ts` 1,386 lines; workspace 544; visit editor 705                       | 870 / 442 / 606 lines respectively, plus delegated services/components; same routes/actions.                            |
| Readability/navigation | Very faint sidebar labels; retained scroll on screen switch                            | Darker muted green, visible focus and reset screen scroll.                                                              |
| Verification           | Step-six historical complete run had two navigation test failures, then directed fixes | Final complete run: **306 unit/component/integration + 65 E2E passed**, no failures; no aggregation of directed reruns. |

## Completion and readiness

Percentages below are checklist-based delivery estimates for the stated scope,
not clinical validation, a certification or a single global product percentage.

| Section                                       | Completion                     | Remaining                                                                                                                         |
| --------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Existing branch review and preservation       | 100%                           | No existing workflow/data deletion.                                                                                               |
| V1 clinic journey (12 requested checkpoints)  | 100% of synthetic V1 scope     | Production operational validation remains separate.                                                                               |
| Existing forms/specialty/document regressions | 100% of existing tested scope  | Specialist review of medical calculations/reference interpretation remains required.                                              |
| Storage implementation/verification           | 88% (7 of 8 checks)            | Live S3 provider verification; seven checks: port, local, S3 protocol adapter, metadata, legacy reads, validation, failure/retry. |
| Activity metadata/privacy                     | 100% of requested seven fields | Universal denied-request/security-monitoring pipeline is later work.                                                              |
| Developer-login safeguards                    | 100% of gate checks            | Remove/keep disabled before public release.                                                                                       |
| Reports/notifications requested coverage      | 70% (matrix above)             | Four filter dimensions and dedicated reports/alerts remain.                                                                       |
| Responsive/basic accessibility                | 75% (6 of 8 checks)            | Cairo/RTL/themes/overflow/keyboard/basic contrast checked; full screen-reader and comprehensive focus audit remain.               |
| Documentation and synthetic demo              | 100% of this delivery          | Seed is isolated/local; no real records or default production passwords.                                                          |

**Demo readiness:** suitable for a supervised synthetic demonstration of existing
ClinicOS operations after the successful final checks; show report limitations
and tiny ordinary-file limit explicitly. `demo:v1` creates a clearly named
synthetic owner/clinic and a specialty visit with 10,000 IQD received, 2,000 paid
and 8,000 net. A second run does not duplicate data or change credentials.

**Production readiness: not ready for public launch or real medical data.**
Separate follow-ups: reviewed replacement for the 4–12 password policy; MFA and
account recovery (not implemented here); independent security/privacy/legal and
specialist review; malware scanning; live S3 IAM/encryption/retention and combined
backup restore; monitoring/incident response; distributed abuse controls before
scaling; full accessibility and load testing; controlled psychiatric file
storage; orphan reconciliation. Advanced reports/alerts are product gaps, not
silently represented as implemented. No Production deployment was performed.

Known non-failing runtime warning: current Prisma PostgreSQL adapter/pg emits a
client query-concurrency deprecation warning; dependency upgrade needs a separate
compatibility review. No warning was hidden by weakening tests.

## Changed files and migration

Changed/new paths (49):

```text
.env.example
.gitignore
README.md
apps/api/package.json
apps/api/src/clinic-attachments.ts
apps/api/src/clinic-billing-service.ts
apps/api/src/clinic-contact.ts
apps/api/src/clinic-notifications.ts
apps/api/src/clinic-reports.ts
apps/api/src/clinic-service.ts
apps/api/src/clinic-sites.ts
apps/api/src/clinic-summary-service.ts
apps/api/src/clinical-documents.ts
apps/api/src/medical-forms.ts
apps/api/src/service.ts
apps/api/src/storage/index.ts
apps/api/src/storage/local.ts
apps/api/src/storage/s3.ts
apps/api/src/storage/types.ts
apps/api/src/workspace-tools.ts
apps/web/app/clinic/clinic.css
apps/web/app/clinic/visit-corrections.tsx
apps/web/app/clinic/visit-editor.tsx
apps/web/app/clinic/visit-list.tsx
apps/web/app/clinic/visit-materials.tsx
apps/web/app/clinic/workspace.tsx
docs/API.md
docs/ARCHITECTURE.md
docs/CLINICAL_DOCUMENTS.md
docs/CLINICOS_FINALIZATION.md
docs/CLINICOS_V1_HARDENING.md
docs/CLINIC_REPORTS_NOTIFICATIONS.md
docs/SECURITY.md
docs/review/clinicos-v1/before-desktop.png
docs/review/clinicos-v1/desktop-light.png
docs/review/clinicos-v1/desktop-report.png
docs/review/clinicos-v1/mobile-dark.png
docs/review/clinicos-v1/tablet-glass.png
package-lock.json
package.json
packages/contracts/src/clinic.ts
playwright.config.ts
prisma/migrations/202611180001_storage_audit/migration.sql
prisma/schema.prisma
scripts/seed-v1-demo.ts
tests/clinical-documents.test.ts
tests/e2e/v1-hardening.spec.ts
tests/migration-roundtrip.test.ts
tests/storage.test.ts
```

New migration **`202611180001_storage_audit`** adds nullable legacy Base64, storage
metadata and consistency checks/uniqueness, and audit branch/outcome with a scoped
foreign key/index. It was applied only to isolated local development/test
databases via the canonical checksum/advisory-lock runner. No applied migration
was edited, old attachment removed, Visit field dropped or historic link moved.

Delivery branch: <https://github.com/subserom/clinicos/tree/feat/clinicos-finalization>.
Commit message: **`chore: harden and verify clinicos v1`**. The delivery response
links its exact commit (the report cannot embed its own content hash).

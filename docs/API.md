> Native owner-paired ClinicOS/ClinicOS+ → LabOS/PharmaOS handoffs are implemented: [SYSTEM_CONNECTIONS.md](SYSTEM_CONNECTIONS.md). Earlier statements deferring all integration are historical; third-party transport and cross-tenant private files remain deferred.

> Owner-attested historical pharmacy invoice reconciliation is now available: [PHARMACY_RECONCILIATION.md](PHARMACY_RECONCILIATION.md). Earlier descriptions of unallocated invoices remain historical; invoices without evidence still stay unallocated.

> Current attachment capacity is 5 MiB; the scoped transport limits and verification are documented in [ATTACHMENT_CAPACITY.md](ATTACHMENT_CAPACITY.md). Earlier size limits below are historical.

# Foundation API contract

Base path `/api`. All mutation requests require `Origin` exactly equal to configured `APP_ORIGIN`, `X-Clinicos-CSRF: 1`, JSON content type, and a body no larger than 32 KB. All protected routes use the HttpOnly `clinicos_session` cookie. Session tokens are never returned in JSON. Unknown schema properties are rejected. Errors: 400 invalid input/invitation, 401 absent/expired authentication, 403 permission/scope/origin denial, 404 scoped record missing, 409 conflict/replay, 429 rate limit. Unexpected errors expose no query parameters or sensitive data.

| Method / path                              | Body or query                                                                                                                                            | Required authorization                                                            |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| GET /health                                | none                                                                                                                                                     | Public DB readiness                                                               |
| POST /auth/register                        | Disabled legacy endpoint                                                                                                                                 | Always 403 SELF_REGISTRATION_DISABLED; creates no account or session              |
| POST /auth/signup                          | name, username, password                                                                                                                                 | Public staff account, throttled                                                   |
| POST /auth/login                           | username, password                                                                                                                                       | Public, throttled                                                                 |
| POST /auth/logout                          | `{}`                                                                                                                                                     | Revokes current session if present                                                |
| GET /auth/me                               | none                                                                                                                                                     | Session; safe user fields and authorized workspaces/branches                      |
| POST /organizations                        | name, branchName                                                                                                                                         | Explicit platform flag; creates owner membership                                  |
| GET /organizations/:id/dashboard           | optional branchId                                                                                                                                        | workspace.view + branch scope                                                     |
| GET /organizations/:id/branches            | none                                                                                                                                                     | workspace.view, scoped response                                                   |
| POST /organizations/:id/branches           | name, optional address                                                                                                                                   | branches.manage, organization-wide                                                |
| GET /organizations/:id/roles               | none                                                                                                                                                     | staff.manage, organization-wide                                                   |
| POST /organizations/:id/roles              | name, permissions[]                                                                                                                                      | roles.manage, no privilege escalation                                             |
| GET /organizations/:id/members             | page (1+), fixed size 50                                                                                                                                 | staff.manage, organization-wide                                                   |
| PATCH /organizations/:id/members/:memberId | active                                                                                                                                                   | staff.manage; cannot suspend owner/self or higher-privilege role                  |
| POST /organizations/:id/invitations        | username, roleId, organizationWide, branchIds[]                                                                                                          | staff.manage; target role cannot exceed actor's permissions                       |
| POST /invitations/accept                   | token                                                                                                                                                    | Session with matching username; atomic consumption                                |
| PATCH /organizations/:id/settings          | name, timezone, locale (ar/en), currency (IQD/USD/EUR)                                                                                                   | settings.manage, organization-wide                                                |
| GET /organizations/:id/audit               | page, fixed size 50                                                                                                                                      | audit.view, organization-wide                                                     |
| GET /platform/organizations                | page, fixed size 50                                                                                                                                      | Explicit platform flag; metadata only                                             |
| GET /platform/clients                      | page, fixed size 50                                                                                                                                      | Explicit platform flag; client metadata and initial account name/username only    |
| POST /platform/clients                     | clientType (doctor/medical_complex), organizationName, accountName, username, password, branchName, specialty (required for doctor, omitted for complex) | Explicit platform flag; atomic fresh tenant-owner account; no platform privileges |

Protected system roles cannot be changed through this API. Invite organization-wide scope uses an empty branch list; scoped invites require one or more branch UUIDs belonging to that tenant. An administrator cannot issue owner invitations. Invitation creation returns `{token}` exactly once. Keep it out of URLs, logs, analytics and screenshots.

Workspace-wide branch and role lists are currently bounded by expected foundation size, not subscription limits. Staff/audit/platform lists are server-paginated. Additional operational modules must add server-side filtering before loading clinical datasets.

## Operational clinic API

Prefix: `/api/organizations/:organizationId/clinic/:branchId`. Every route resolves active tenant/branch membership and the explicit permission. Clinical JSON bodies are limited to 128 KB; other endpoints retain 32 KB. All mutations retain the same CSRF and session requirements.

| Resource                                         | Operations                                                          | Permission      |
| ------------------------------------------------ | ------------------------------------------------------------------- | --------------- |
| `profile`                                        | GET/PATCH versioned branch settings                                 | settings.manage |
| `patients`, `patients/:id`                       | GET/POST list/create; GET/PATCH contact detail                      | patients.manage |
| `patients/:id/health`                            | PATCH medical summary                                               | clinical.manage |
| `patients/:id/attachments`, `attachments/:id`    | POST private file; GET authenticated download (or `format=json`)    | clinical.manage |
| `queue`, `queue/:id`                             | GET day list; POST booking/walk-in; PATCH arrived/cancelled/no_show | queue.manage    |
| `follow-ups`                                     | GET pending safe scheduling projection                              | queue.manage    |
| `queue/:id/start`, `call-next`                   | POST start selected/next arrived patient, optional serviceName      | clinical.manage |
| `visits`, `visits/:id`                           | GET search/list/detail; PATCH versioned draft                       | clinical.manage |
| `visits/:id/complete`, `visits/:id/corrections`  | POST idempotent completion / appended correction                    | clinical.manage |
| `visits/:id/payments`, `visits/:id/discount`     | POST keyed partial payment; PATCH discount                          | finance.manage  |
| `materials`, `services`                          | GET clinical consumable/service choices                             | clinical.manage |
| `finance`                                        | GET from/to, page and ledger (revenue/expenses/payroll/inventory)   | finance.manage  |
| `expenses`, `expenses/:id/payments`, `inventory` | POST liability / keyed payment / atomic stock purchase              | finance.manage  |
| `overview`                                       | GET 1/7/30 days, Baghdad calendar aggregates                        | clinical.manage |

### Reception schedule additions

Within the same scoped clinic prefix:

| Method/path                          | Behavior                                                                                                                         | Permission                                                  |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| GET `schedule?day=&q=&status=&page=` | Ten rows/page, filtered total, daily metrics and clinic hours                                                                    | `queue.manage`                                              |
| GET `patient-search?q=`              | Minimal identity lookup for booking; no clinical or registration notes                                                           | `queue.manage`                                              |
| POST `reception-bookings`            | One UUID request key, an existing patient ID or new patient, and booking data; atomic registration/booking and replay protection | `queue.manage`; new patient also requires `patients.manage` |

A scheduled appointment stores Baghdad-local `appointmentTime` within clinic hours; a sequential booking omits it. An appointment alone does not record arrival. New registration supports recorded age in years/months, marital/employment status and administrative notes. Existing birth dates remain preserved. The `queue` endpoint remains compatible. See [RECEPTION_SCHEDULE.md](RECEPTION_SCHEDULE.md) for strict payload details and [CLINICOS_FINALIZATION.md](CLINICOS_FINALIZATION.md) for current verification.

`POST /api/auth/change-password` verifies currentPassword/newPassword using the existing 4–12 policy, revokes every account session and clears the current cookie. It rejects temporary passwordless developer identities. Detailed strict request schemas: `packages/contracts/src/clinic.ts`. See [CLINIC_WORKFLOWS.md](CLINIC_WORKFLOWS.md) for retry rules, print behavior and limits.

## System-aware login and platform management

`POST /auth/login` also accepts optional `system` (`ClinicOS`, `ClinicOS+`, `PharmaOS`, `LabOS`) and LabOS `specialty` (`pathology`, `radiology`, `dental`, `optics`). A selected product must match an active membership and enabled organization; LabOS also requires the specialty in both organization and membership grants. `/auth/me` includes `mustChangePassword` and workspace `system`. Temporary-password sessions can only inspect their identity, log out or change their password until a successful change revokes all sessions.

`GET /auth/access?system=...&specialty=...` verifies an authenticated workspace selection on the server. Clinical APIs separately check active account, membership, manual entity access, current subscription (where periods exist), clinical system and tenant/branch permission.

All endpoints below require an explicit active platform owner, in addition to the existing mutation Origin/JSON/CSRF controls. They never return patient records, medical results, password hashes or session tokens.

| Method / path                          | Behavior                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| GET /platform/overview                 | Administrative system counts, current trials, expiry alerts, receipt-date monthly collections and follow-up subscriptions |
| GET /platform/entities                 | Search name/phone, filter system and subscription state, paginated entity/period/receipt metadata                         |
| POST /platform/entities                | Atomically creates entity, first administrator, first period and explicitly supplied initial receipt                      |
| PATCH /platform/entities/:id           | Contact data, enabled LabOS specialties and independent manual access flag                                                |
| POST /platform/entities/:id/periods    | Snapshot a first/renewal period; validates duration/date/price; optionally records an explicit partial receipt            |
| POST /platform/entities/:id/receipts   | Partial payment bound to a period, date, method and idempotency key                                                       |
| GET /platform/accounts                 | Administrative accounts, membership permissions, LabOS scopes, active state and last successful login                     |
| POST /platform/accounts                | Scoped administrator creation, never platform-owner elevation                                                             |
| PATCH /platform/accounts/:membershipId | Name, permissions, allowed LabOS scopes and account-wide active state                                                     |
| POST /platform/accounts/:userId/reset  | One-time returned temporary password, forced change, revocation of existing sessions                                      |
| GET /platform/events                   | Read-only audit, actor/action/entity/date filtering, nonsecret before/after snapshots                                     |
| GET /platform/config                   | Platform metadata, plans/prices, trial/expiry rules, methods and revision                                                 |
| PATCH /platform/config                 | Validated configuration with optimistic revision conflict protection                                                      |
| GET /platform/sessions                 | Current owner's session timestamps and current-session marker                                                             |
| POST /platform/sessions/revoke-others  | Revokes every other owner session; current session remains                                                                |

Bodies use the strict Zod contracts in `packages/contracts/src/platform.ts`. Period and receipt `requestKey` values are UUIDs; a repeated identical receipt is returned without another payment, and mismatched key reuse returns 409. Amounts are integral IQD; dates are ISO calendar days, with Baghdad presentation and monthly accounting boundaries. `POST /auth/change-password` verifies the current password and revokes every session, including the current one. The browser's confirmation field is compared locally and not persisted or audited.

## Dynamic medical forms

Clinic-scoped templates, immutable published versions, assignments and visit answers are documented in [DYNAMIC_MEDICAL_FORMS.md](DYNAMIC_MEDICAL_FORMS.md), including permissions, strict payloads, revision handling and legacy compatibility. Existing queue start/call-next accepts optional `formAssignmentId`.

## ClinicOS structured prescriptions and clinical orders

See [CLINICAL_DOCUMENTS.md](CLINICAL_DOCUMENTS.md#api) for the complete request
contracts, clinical/administrative permission separation, psychiatric scope,
state transitions, idempotency and late-result semantics. Routes are under
`/api/organizations/:org/clinic/:branch/visits/:visit` and are ClinicOS-only.
Existing legacy Visit prescription, corrections and print behavior are retained.

## ClinicOS reports and personal notifications

[CLINIC_REPORTS_NOTIFICATIONS.md](CLINIC_REPORTS_NOTIFICATIONS.md#api) documents
the shared cash-recognition calculations, exact period/method scope, clinical
metrics, CSV contracts, personal notification state, authorization and migration.
These report/notification routes are ClinicOS-only and reuse existing clinical
order/result events. No external delivery integration was added.

## Private clinical attachment compatibility (V1)

Base: `/api/organizations/:org/clinic/:branch`. Both routes require active tenant and branch scope and `clinical.manage`; platform-owner identities are rejected. Patient identity is checked inside the selected branch before storage access. Existing shared clinic routes are preserved for compatibility.

| Route                                | Contract                                                                                                                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST `patients/:patient/attachments` | Strict `{filename,mime,contentBase64,requestKey?:UUID}`. PDF, PNG or JPEG with matching extension/signature; nonempty, at most 18,000 decoded bytes. Returns ID/name/MIME/time only. |
| GET `attachments/:id`                | Authenticated binary attachment download with content disposition. Same route for old Base64 and new local/S3 objects.                                                               |
| GET `attachments/:id?format=json`    | Existing `{downloadBase64,mime}` client transport; bytes are read from the selected backend after authorization.                                                                     |

New rows persist storage kind, opaque key, byte size and SHA-256, with NULL database Base64. JSON/base64 HTTP transport remains compatible and bounded; it is not database file storage. Optional `requestKey` retries return the same file for identical patient/name/type/content; changed reuse returns 409. Storage/verification failure returns 503 and does not commit metadata for missing bytes. Invalid files return 400; unauthorized scope 403, scoped missing file 404. Psychiatric visit/result file linking remains rejected. No public bucket, presigned file API or external clinical integration was introduced.

The existing owner-only organization JSON export remains portable: new object-backed files include their Base64 bytes in the **response**, read through the same scoped download service; PostgreSQL remains metadata-only. A missing/unavailable object fails export instead of returning an incomplete backup. Existing psychiatric-read authorization remains enforced before export.

Activity now includes nullable `branchId` and `outcome` (`success`, `failure`, `denied`), alongside organization, actor, action, target and time. Scoped clinic mutations, form/document events, CSV export and attachment reads/failures supply branch context. Instrumentation records successful business events and storage failures; it does not claim a durable event for every HTTP denial. Activity never includes clinical text or filenames. Protected prescription/order change history is a separate clinical record.

## Existing-system operations (finalization branch)

All paths below reuse the current session/CSRF/tenant/access/branch boundaries.
Pharmacy routes are relative to `/specialist/PharmaOS/:branch`, lab routes to
`/specialist/LabOS/:branch` with required `?specialty=pathology|radiology|dental|optics`.
The platform owner has no automatic clinical access.

| Method/path | Input / behavior | Existing permission |
| --- | --- | --- |
| GET `/operations` (pharmacy) | `from,to,method`; scoped lines/returns/movements/shifts/expenses and authorized summary | stock, sell or finance; response redacted accordingly |
| PATCH `/operations/products/:id` | full product, explicit larger-unit factors/prices, active, version; immutable base unit | `pharmacy.manage` |
| POST `/purchases`, `/sales` | existing inputs plus payment method and optional line unit/product version; actual FEFO allocation | stock / sell |
| POST `/operations/counts` | intent key, reason, expected and counted quantities per batch; atomic stale check | stock |
| POST `/operations/returns` | original invoice/line IDs, quantities, date, actual refund/method, restock/discard, reason, intent key | stock; sale also requires sell or finance |
| POST `/operations/shifts` | intent key/opening cash; one open per actor/branch | sell |
| POST `/operations/shifts/:id/close` | counted cash/note; fixed snapshot, note required for difference | own sell shift or finance |
| POST `/operations/expenses` | intent key, description, category, amount, dueOn | finance |
| POST `/operations/expenses/:id/payments` | intent key, amount, paidOn, method; partial payments bounded by balance | finance |
| GET `/operations` (lab) | specialty-scoped catalog/versions/profile and reception-only appointments | lab requests/results/approve or settings |
| POST `/operations/catalog` | stable code, name, price, restricted medical-form definition | settings |
| POST `/operations/catalog/:id/versions` | same fields + expectedVersion; new immutable version | settings |
| PATCH `/operations/catalog/:id` | active/version; preserves historical requests | settings |
| PATCH `/operations/schedule` | version, structured schedule or null; checks existing future bookings | settings |
| POST `/operations/appointments` | intent key, reference, phone, serviceVersionId, Baghdad day/time; capacity serialized | lab requests |
| PATCH `/operations/appointments/:id` | version, arrived/cancelled; no change after request link | lab requests |
| POST `/requests` | legacy inputs plus optional serviceVersionId, appointmentId and method; template snapshot | lab requests |
| PATCH `/requests/:id` | existing details/version/status plus schema-validated `values` for snapshotted requests | results/approve/delivery per existing transition |
| GET/POST `/requests/:id/files` | safe metadata / filename,MIME,Base64 transport,intent key; private object-backed storage | results or approve read; results write before review |
| GET `/requests/:id/files/:fileId` | freshly scoped, integrity-checked bytes in existing JSON download format | results or approve |

Clinic report query now accepts `doctorId`, `serviceName`, `visitType` and
`visitStatus`. GET `/organizations/:org/clinic/:branch/reports/options` supplies
scoped options; GET `reports/operations?kind=followups|inventory` and
`reports/export.csv?kind=followups|inventory` share report filters and permission
rules. POST `notifications/refresh-alerts` evaluates actual waiting/receivable
sources; `category=operations` lists personal states. Settings add optional
`waitingAlertMinutes`/`debtAlertDays`; zero disables that source. The background
scanner runs every 30 seconds outside test mode.

Complex destination create/update accepts optional structured `workSchedule`;
updating it requires the current `version`. No field means preserve the old setting.
Complex queue creation accepts optional `day`, `walkIn` (default true) and
`appointmentTime`. A configured schedule is enforced through both complex and
clinic queue routes. GET `/complex/:org?day=YYYY-MM-DD` selects reception day;
PATCH `/complex/:org/queue/:id` accepts arrived/cancelled/no_show and checks current
state, day, branch and clinical link. Original rooms/text hours remain.

See [SYSTEMS_COMPLETION.md](SYSTEMS_COMPLETION.md) for financial filter meanings,
legacy-cost boundaries, migrations and executed verification.

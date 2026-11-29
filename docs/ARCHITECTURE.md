# Architecture and decisions

## Shape

A TypeScript modular monolith: Next.js 16 / React 19 UI in apps/web, NestJS API in apps/api, PostgreSQL 17 and Prisma 6 migrations in prisma. Prisma 6 is intentionally pinned to version 6.19.3 to use its stable JavaScript query engine; CLI generation uses its opt-in JS schema engine, while a checksum-verified SQL runner applies versioned migrations (see DECISIONS.md). npm workspaces and a committed lockfile make installation reproducible. Node 22.12+ (tested on 24).

The browser calls same-origin /api; Next rewrites to the private Nest API. Cookies stay HttpOnly. The API checks sessions, membership, role permissions, branch scope and request origin before data access. No browser tokens/localStorage credentials. Client contracts (Zod) live in packages/contracts, translations in packages/localization. UI does not decide authorization.

## Boundaries

Auth owns identity and sessions. Organization service owns memberships, roles, branches, invitations, settings and administrative audit. Platform routes return metadata only with a separate platform flag provisioned by an operator CLI. ClinicOS has operational scheduling, visits, versioned medical forms, structured prescriptions/orders, finance, reports and personal notifications. These modules share authorization and composite tenant/branch constraints. No microservices, Redis or BullMQ were added. Private attachment storage now uses a local development adapter or S3-compatible production adapter.

## Routes

Public: `/` system selector, `/login` system sign-in and `/join` invited staff entry. Authenticated: `/clinic` and the ClinicOS site chooser, `/owner` (platform owner), plus existing sibling system routes. Clinic APIs live under `/api/organizations/:org/clinic/:branch`; the API documentation describes foundation/platform routes and strict contracts. Public customer organization creation is disabled. OpenAPI remains private at `/api/docs`. Patient portal and password recovery remain planned.

## Extension contracts

Tenant ID comes from a route but is validated against the current user's active membership on every request. A branch scope is either organization-wide or an explicit membership-to-branch relation. New modules must use authorize() and composite tenant relations; write and audit in one transaction. Feature activation cannot enable code marked unimplemented. Future API integrations are versioned separately; no device connectivity is claimed.

## Conventions

Strict TS; bounded validated external input; reject unknown keys; UTC instants with Asia/Baghdad calendar boundaries for clinic reporting; integer IQD. Domain services are separate from controllers and UI. Integration tests use disposable synthetic organizations and a dedicated database. Never log request bodies or secrets. Add module tests before advancing.

## V1 boundaries

`ClinicalService` keeps its existing controller interface, scope checks and branch transaction lock. It delegates attachment lifecycle to `ClinicAttachmentService`, billing mutations to `ClinicBillingService`, and finance/overview projection to `ClinicSummaryService`. Existing reporting-core, CSV, notification, medical-form and clinical-document modules remain shared. `clinic-contact` preserves the original patient projection.

The doctor workspace composes its existing dynamic renderer/autosave, prescription and order components. Visit list, material consumption and completed-visit corrections now have separate components (`visit-list`, `visit-materials`, `visit-corrections`); existing actions, CSS and permissions remain.

```mermaid
flowchart LR
  UI[Existing ClinicOS workspace] --> API[Scoped clinic controllers]
  API --> C[ClinicalService]
  C --> Billing[ClinicBillingService]
  C --> Summary[ClinicSummaryService]
  C --> Files[ClinicAttachmentService]
  Summary --> Reports[Existing reporting core]
  Files --> Port[AttachmentStorage]
  Port --> Local[Private local development directory]
  Port --> S3[Private S3-compatible bucket]
  Files --> PG[(PostgreSQL metadata and audit)]
```

New attachments write and verify bytes before a metadata/audit transaction. Existing `legacy` rows keep their Base64. Every download passes clinical, tenant, branch and patient checks; no public object URL or presigned link bypasses them. See [V1 hardening](CLINICOS_V1_HARDENING.md) for failure semantics and production limitations.

## Existing-system operations extension

`SpecialistController` retains shared membership, system, specialty, branch, access
and CSRF boundaries. It delegates trading to `PharmacyTrading` and reports to
`LabReporting`. Separate pharmacy/lab operations controllers use those same
boundaries. Public pharmacy invoice JSON never contains allocated purchase cost;
private immutable invoice lines hold actual FEFO batch allocations. Returns,
movements, stocktakes, expenses/payments and closed cash shifts preserve originals.

Lab catalog versions are append-only. A new request snapshots its definition and
validates values with the existing medical-form engine; the existing shared
renderer displays them. Approved reports and snapshots are database-protected.
`LabAttachmentsController` reuses private `AttachmentStorage`, signature/name/size
validation and verify-before-metadata semantics; files bind to an exact scoped lab
request. Reception projections redact both legacy and structured clinical values.

`complex-schedules` is shared by complex reception and direct clinical booking.
Schedules are opt-in and never parsed from historical free text. Branch locks
serialize slot capacity and schedule revisions. Complex management/native/specialist organization locks use
`FOR NO KEY UPDATE`, retaining serialization while allowing foreign-key key-share
reads for branch-scoped clinical writes. Shared schedule contracts/components use
Baghdad local slots. Existing internal departmental flows remain. That scheduling increment did not
introduce external delivery; the later native paired delivery is described below.

## Native paired system delivery

[SYSTEM_CONNECTIONS.md](SYSTEM_CONNECTIONS.md) adds explicit owner-paired branch
connections, persistent handoff snapshots and recipient inboxes within this
monolith/database. ClinicOS and ClinicOS+ doctors send approved orders/finalized
prescriptions to enabled LabOS/PharmaOS branches or complex departments. Existing
lab creation/approval and normal pharmacy checkout remain authoritative; approved
results append to the original clinical order and existing personal notifications.
Cross-tenant files, full patient histories, stock balances and payments are not
synchronized. Restricted visits remain excluded. Composite FKs, transactionally
recorded metadata-only audit and immutable snapshots isolate the two endpoints.
`branch-locks.ts` orders complex organization locks before sorted branch locks,
and is shared by native handoffs and specialist writes to avoid reverse-order
locks with existing complex edits. Third-party transport interfaces remain ports.

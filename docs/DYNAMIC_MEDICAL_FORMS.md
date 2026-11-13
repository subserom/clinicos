# Dynamic Medical Forms Engine v1

The [specialty catalog](SPECIALTY_MEDICAL_TEMPLATES.md) adds 18 immutable bases, specialized typed widgets and restricted psychiatry permissions on this same engine.

The subsequent [Dynamic Doctor Workspace](DYNAMIC_DOCTOR_WORKSPACE.md) adds autosave and a permission-aware Settings template manager. The implementation and verification below describe the engine baseline; current UI behavior is documented in that guide.

Implemented within ClinicOS on `feat/clinicos-finalization`; no separate application, production deployment or password-policy change. Existing Visit fields, records, corrections, finance, inventory and scheduling remain authoritative and available.

## Data model

```mermaid
erDiagram
  Branch ||--o{ MedicalFormTemplate : "owns custom templates"
  MedicalFormTemplate ||--|{ MedicalFormVersion : versions
  Branch ||--o{ MedicalFormAssignment : scopes
  MedicalFormVersion ||--o{ MedicalFormAssignment : "pins published version"
  User o|--o{ MedicalFormAssignment : "optional doctor restriction"
  Branch ||--o{ Visit : contains
  Visit ||--o| VisitMedicalForm : "one clinical form"
  MedicalFormVersion ||--o{ VisitMedicalForm : "original published version"
  MedicalFormAssignment o|--o{ VisitMedicalForm : "selected authorization"
```

| Table | Purpose and important fields |
| --- | --- |
| `MedicalFormTemplate` | Identity/name; either global `builtInKey`, or exact `organizationId` + `branchId` clinic scope; creator/time. |
| `MedicalFormVersion` | Unique `(templateId, number)`; draft/published; strict JSON `definition`; optimistic `revision`; creator/publication time. |
| `MedicalFormAssignment` | Tenant/branch, published version, optional specialty and doctor, active flag, revision. A null doctor permits any properly authorized clinician at that branch. |
| `VisitMedicalForm` | One per Visit; tenant/branch, template/version/assignment references, immutable `definitionSnapshot`, typed JSON `values`, revision/editor/timestamps. |

Composite foreign keys bind visits, branches and assignments to the same tenant. SQL triggers also reject cross-clinic custom bindings, snapshots different from the published definition, changes to version/snapshot identity, all mutations of published versions, built-in mutations, and changes/deletion of completed answers. Templates with published versions have immutable metadata. No delete endpoint is exposed. User attribution UUIDs remain historical scalar IDs except the assignment doctor's FK.

The initial version supports **one form per visit**, including repeating sections inside that form. Each clinic branch owns its custom templates; copy a base template into the desired branch instead of sharing private templates between branches. Assignments pin an explicit published version and can be moved to a newer version. Existing visits retain their original version, labels, units, options and values. Revoking an assignment prevents further use on open visits; authorized historical clinical viewing remains available.

## Schema and values

Contracts: `packages/contracts/src/medical-forms.ts`. Both API schema writes/publication and answer writes/completion validate on the server with strict Zod objects. Unknown properties, duplicate IDs/bindings/options, invalid numeric ranges, unsupported widgets, extra answer keys and values with incorrect types are rejected.

Supported types:

- `short_text`, `long_text`, `number`, `date` (real calendar YYYY-MM-DD), `time` (HH:mm).
- `select`, `multi_select`, `checkbox`, `radio`.
- `measurement` with a value and one of the declared units.
- `vitals` with selected metrics from a fixed typed registry: blood pressure, pulse, temperature, oxygen saturation, respiration, weight, height.
- `repeating_table`: up to 8 primitive typed columns, up to 50 rows; nested tables are rejected.
- `note`: escaped heading/plain text, no answer.
- `attachment`: an existing private attachment ID belonging to the same tenant, branch and patient; no public URL or executable markup.
- `custom`: a **coded widget whitelist** (`text`, integer `rating` 0–10, `segmented` declared options). Extending this registry requires reviewed application code and validation.

Limits: 80 fields, 50 options/choice, 10 measurement units, 4,000 characters/text (legacy follow-up period 120), 48,000 UTF-8 bytes/schema and 64,000 UTF-8 bytes/answers, within the existing 128 KB clinical HTTP body limit. IDs are restricted identifiers; prototype-sensitive keys are rejected. JSON does not contain evaluable expressions, JS, HTML components, event handlers or arbitrary URLs. Text resembling markup is rendered as text through React; no eval or HTML injection is used.

`schemaVersion: 1` also fixes vital metric meanings/units and widget behavior. Future semantic registry changes must introduce an explicitly supported schema version rather than reinterpret v1 records. Draft answers can be incomplete. Completion checks every required field, selected vital, and required table cell; checkbox `false` is a valid answer (not mandatory consent). Numeric limits are input validation, not clinical diagnosis guidance.

## Authorization

Every endpoint below requires a valid existing session, active tenant and branch scope, existing `clinical.manage`, **plus** its `forms.*` permission. Platform-owner accounts have no clinical override. Secretaries cannot access this API even if mistakenly granted a forms permission without `clinical.manage`. Existing CSRF/origin protections remain enabled.

| Permission | Capability |
| --- | --- |
| `forms.view` | View eligible templates/versions, assignments and clinical visit forms. |
| `forms.edit` | Create/clone clinic templates and edit drafts/create new versions. |
| `forms.publish` | Publish versions, assign/restrict/disable them for the branch. |
| `forms.use` | Select an allowed assignment and save/complete its visit answers. |

The migration grants view/use to existing clinical roles and all four permissions to clinic owners with clinical access. New Doctor roles receive view/use; the existing Owner role receives the permission registry. Nonclinical Administrator and Secretary roles do not gain clinical access. Editing/publishing permission is not a substitute for clinical access. A clinician needs view plus use for the interactive UI. Branch grants and specialty restrictions apply server-side; doctor-specific assignments cannot name outsiders, inactive accounts, nonclinical users or platform-owner identities.

Nonmanagers see only published, assigned custom templates available to them; designers with edit or publish permission can inspect their scoped drafts. All clinicians with view permission at the branch may read historical visit forms as part of existing clinical access, even after assignment deactivation. Changing account/branch access still blocks that reading.

## API

Prefix `P = /api/organizations/:organizationId/clinic/:branchId`.
Mutations require the existing `Origin`, `X-Clinicos-CSRF: 1`, JSON content type and HttpOnly session cookie. They use tenant/branch locks and transactions; request bodies are strict.

| Method and path after P | Body/query | Forms permission |
| --- | --- | --- |
| GET `medical-forms/templates` | None | view |
| POST `medical-forms/templates` | `{name, definition}` → template + draft v1 | edit |
| POST `medical-forms/templates/:id/clone` | `{name, versionId}` of a scoped or built-in published source → new clinic draft | edit |
| GET `medical-forms/templates/:id/versions` | None; newest first, drafts restricted | view |
| POST `medical-forms/templates/:id/versions` | `{sourceVersionId}` of a published version → next draft | edit |
| GET `medical-forms/versions/:id` | None | view |
| PATCH `medical-forms/versions/:id` | `{revision, definition}`; draft only | edit |
| POST `medical-forms/versions/:id/publish` | `{revision}`; repeat publication returns existing immutable version | publish |
| GET `medical-forms/assignments` | Optional `?available=1` filters current clinician's usable assignments, including for managers | view |
| POST `medical-forms/assignments` | `{versionId, doctorId?, specialty?, active?}` | publish |
| PATCH `medical-forms/assignments/:id` | `{revision, versionId?, doctorId?, specialty?, active?}`; same template only | publish |
| GET `visits/:id/medical-form` | Returns form snapshot/values/revision, `visitVersion`, completed/legacy flags and scoped attachment choices | view |
| PATCH `visits/:id/medical-form` | `{revision, visitVersion, values}` | use |

POST returns 201; GET/PATCH 200. Invalid schemas/answers/references return 400, absent session 401, permission/doctor/specialty denial 403, out-of-scope/missing resource 404, stale revision or completed/published mutation 409. Lists currently cap at 100 (no pagination/search builder in v1).

Example custom draft:

```json
{
  "name": "Clinic examination",
  "definition": {
    "schemaVersion": 1,
    "title": "Clinic examination",
    "fields": [
      {"id":"reason","type":"long_text","label":"سبب الزيارة","legacyKey":"reason"},
      {"id":"pressure","type":"measurement","label":"الضغط","units":["mmHg"],"required":true},
      {"id":"rating","type":"custom","widget":"rating","label":"التقييم"}
    ]
  }
}
```

After publication/assignment, existing `POST queue/:id/start` and `POST call-next` accept optional `formAssignmentId` alongside existing start options. Omission attaches the general compatibility form. A custom assignment requires use permission and its exact tenant/branch/doctor/specialty restrictions; there is no arbitrary template-ID shortcut.

Answer example (use revisions returned by GET, not fixed literals):

```json
{"revision":0,"visitVersion":0,"values":{"reason":"بيانات صناعية","pressure":{"value":120,"unit":"mmHg"},"rating":3}}
```

PATCH merges provided answers; omitted fields survive, explicit `null` clears. Unknown keys are rejected. Both revisions guard against stale writes. Legacy-bound values update Visit columns and its version atomically; attachment ownership is validated. Actions are audited by IDs/action/time without clinical answer values, passwords or tokens.

## Compatibility and UI

Built-in general template `general-v1` contains reason, examination, diagnosis, treatment plan, prescription, follow-up period/day. Its IDs are fixed in the contracts. A clinic owner **clones** a published base; direct editing/extension of the built-in identity is denied. New versions always get a new version ID; published rows never change in place.

Original Visit fields remain present and are not migrated away. Their existing save path synchronizes the general form in the same transaction; custom legacy bindings also synchronize while enforcing form-use permission. General implicit use preserves existing clinical workflows; the new explicit form API/custom use requires forms permissions. Existing general completion still requires the original reason or diagnosis condition. A custom form can complete using its validated answers. Correcting completed visits remains the existing append-only Visit correction mechanism, not rewriting answers/snapshot.

The minimal UI reuses existing ClinicOS components/themes: the doctor queue shows a selector only when allowed assignments exist; the visit editor renders typed custom fields, repeating rows and private attachment choices. General visits retain the original editor. Custom answers have an explicit Save button; completion/navigation is blocked while they are unsaved, browser close warns, and material autosave is serialized by disabling conflicting edits. Version conflicts keep local inputs for review; Reload deliberately discards them. Completed custom forms and the previous-visit dialog display the original read-only snapshot. Template authoring/publication is API-based in v1; no drag/drop template designer is claimed.

Clinical owner exports include scoped form templates, versions, assignments and visit snapshots/answers. No PharmaOS/LabOS/ClinicOS+ screens were redesigned; shared permission registration/export and the existing clinical service necessarily include these new records.

## Safe migrations

- `202611130001_medical_forms`: additive four tables/constraints/index, seeded immutable general v1, copies existing Visit content to compatibility snapshots, grants clinical-role permissions, installs protection triggers. **Does not update/delete existing Visit content.**
- `202611130002_medical_forms_identity`: compound VisitMedicalForm identity index for Prisma's scoped one-to-one relation and immutable assignment identity guard.

Apply only with the existing checksum/transaction runner: `npm run db:generate`, then `npm run db:migrate` using the intended development DATABASE_URL. No db push, applied-migration edits, trigger disabling or production DB was used. Reapplication is safe through the existing migration history runner. Completed/imported legacy visits without an engine row are displayed through a read-only fallback using the seeded DB version and original Visit columns; GET never mutates historical rows.

## Verification

See the recorded results below. All fixtures are synthetic and databases local development/test only. The integration cases cover scopes, role/doctor restrictions and revoked use, version immutability, old snapshots, invalid schemas/values, required completion, private attachment references and legacy compatibility. Browser tests exercise typed widgets and safe plain-text rendering, then upgrade the assignment and verify unchanged old visit rendering/completion on desktop and mobile.

Verified on 2026-11-13 using local synthetic development/test PostgreSQL:

| Check | Actual result |
| --- | --- |
| Prisma generate | Passed, Prisma Client 6.19.3. |
| Development and test migrations | Both new migrations applied; checksum-protected rerun reports current. |
| Existing-data verification | 31 pre-migration visits, 31 compatibility snapshots, **0 content mismatches** against all original clinical columns. |
| `npm run typecheck` | Passed (API, web and tools). |
| `npm test` on isolated `_test` database | **174 passed, 0 failed**, 21 files; includes 15 engine schema/integration cases. |
| `npm run build` | API TypeScript build and Next.js optimized production bundle passed. This is a local build, not deployment. |
| Full Playwright suite, Chromium, one worker | **50 passed, 0 failed**, desktop + mobile; 6.2 minutes, including both engine browser cases. |
| Final save-in-flight interlock | After the final one-line UI guard, rebuilt API/web and reran both engine browser cases: **2 passed, 0 failed**. These are repeat executions of the same two cases, not two extra unique tests. |
| `git diff --check` | Passed. |

The full browser suite verified existing login, clinic/site selection, secretary/doctor workflows, visits, finance, settings, waiting display, shared themes and the other existing products. The engine browser test verified typed controls, explicit save, blocking unsaved navigation/completion, preserving answers across material autosaves, markup as plain text, private attachment references and old snapshot labels/units after assignment upgrade. Desktop/mobile screenshots were also inspected/generated. No production DB, real patient information or paid infrastructure was used.

A pre-existing pg/Prisma concurrent-query deprecation warning remains in integration/API logs; assertions and transactions passed. Template authoring is API-based; pagination beyond the documented 100-row lists and a drag/drop designer are outside this first engine version. No production readiness or backup-restore validation is claimed by these local results.

## Changed-file inventory

New implementation:

- `packages/contracts/src/medical-forms.ts`: versioned definition/value contracts and widget registry.
- `apps/api/src/medical-forms-core.ts`: transaction-safe attachment, compatibility synchronization and completion validation.
- `apps/api/src/medical-forms.ts`: scoped templates/versions/assignments/answers controller.
- `apps/web/app/clinic/forms/picker.tsx`: allowed assignment selector.
- `apps/web/app/clinic/forms/renderer.tsx`: safe typed renderer and versioned answer editor.
- `prisma/migrations/202611130001_medical_forms/migration.sql`: additive schema/backfill/protection.
- `prisma/migrations/202611130002_medical_forms_identity/migration.sql`: identity index/assignment guard.
- `tests/medical-forms.test.ts`: 15 schema/integration cases (including parameterized unsafe schemas).
- `tests/e2e/medical-forms.spec.ts`: browser workflow on both projects.
- `docs/DYNAMIC_MEDICAL_FORMS.md`: this model/API/decisions/verification guide.

Existing integration points:

- `prisma/schema.prisma`: four new models and scoped relations, no removed Visit columns.
- `apps/api/src/app.ts`: register controller.
- `apps/api/src/clinic-service.ts`: attach on start, sync on draft, validate on completion, expose safe form metadata.
- `apps/api/src/service.ts`: initial clinical role permissions.
- `apps/api/src/workspace-tools.ts`: include new records in existing owner export.
- `packages/contracts/src/index.ts`: four permissions.
- `packages/contracts/src/clinic.ts`: optional start assignment ID.
- `packages/localization/src/index.ts`: permission labels.
- `apps/web/app/clinic/queue.tsx`: select assignment for new visits.
- `apps/web/app/clinic/shared.tsx`: safe form metadata type and specific error messages.
- `apps/web/app/clinic/visit-editor.tsx`: reuse existing editor, render custom snapshot, retain materials/printing/corrections, guard unsaved answers.
- `docs/API.md`, `README.md`: links to current engine documentation.

No existing file or historical document was deleted. Only duplicate legacy inputs are conditionally replaced for custom-form visits; general visits retain those inputs. No dependency, password-policy, deployment or product-theme files changed.

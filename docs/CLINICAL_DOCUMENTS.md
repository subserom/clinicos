> Native owner-paired ClinicOS/ClinicOS+ → LabOS/PharmaOS handoffs are implemented: [SYSTEM_CONNECTIONS.md](SYSTEM_CONNECTIONS.md). Earlier statements deferring all integration are historical; third-party transport and cross-tenant private files remain deferred.

# ClinicOS structured prescriptions and clinical orders

Step six extends these records with [cash/activity reports and personal result notifications](CLINIC_REPORTS_NOTIFICATIONS.md). Step seven adds [private local/S3 storage, metadata-only new attachments and activity branch/outcome](CLINICOS_V1_HARDENING.md); existing legacy file reads and psychiatric-file deferral remain. The implementation and verification below remain the historical step-five record.

Implemented on `feat/clinicos-finalization`, based on `6e6f5ce`. This is the fifth
clinical-workspace increment. It reuses the existing visit, authentication,
branch scope, mental-health grants, private attachments, shared UI tokens and
print sheet. No PharmaOS, LabOS or ClinicOS+ workflow is replaced. Password policy
remains **4–12**. All verification uses synthetic data.

## Data model

```mermaid
erDiagram
  Visit ||--o| ClinicPrescription : original
  ClinicPrescription ||--o{ ClinicPrescriptionChange : revisions
  Visit ||--o{ ClinicalOrder : requests
  ClinicalOrder ||--o{ ClinicalOrderResult : append_results
  ClinicalOrder ||--|{ ClinicalOrderEvent : append_history
  ClinicalAttachment o|--o{ ClinicalOrderResult : ordinary_private_file
  User ||--o{ ClinicPrescription : responsible_doctor
  User ||--o{ ClinicalOrder : responsible_doctor
  User ||--o{ ClinicPrescriptionChange : acting_doctor
  User ||--o{ ClinicalOrderResult : records_result
  User ||--o{ ClinicalOrderEvent : performs_change
```

Prisma scalar models keep scoped reads explicit, following the existing forms engine; SQL composite foreign keys and triggers are the authoritative relationship and immutability constraints.

Every new record carries `organizationId`, `branchId`, `patientId`, `visitId`.
Composite foreign keys verify this scope against the visit, parent order or
prescription and, when supplied, the patient's private attachment. Responsible
doctor IDs must match the original visit's doctor. Acting users and names are
stored separately in changes, results and events.

| Table                      | Stored data                                                                                                           |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `ClinicPrescription`       | One original per visit; JSON medication rows, draft revision, finalization time, frozen legacy text and print context |
| `ClinicPrescriptionChange` | Append-only full draft/correction snapshots, sequence, correction reason, actor, time, idempotency key/hash           |
| `ClinicalOrder`            | Six kinds, physician-entered name/details, status, optimistic revision, responsible doctor, creator and time          |
| `ClinicalOrderResult`      | Append-only text, optional ordinary private attachment, doctor comment, actor/time; late results supported            |
| `ClinicalOrderEvent`       | Append-only action, before/after snapshots, actor/time, idempotency key/hash                                          |

Medication rows contain stable UUID, **name, pharmaceutical form, strength,
physician-written dose, frequency, duration and instructions**. All are plain
text. No dose suggestions, catalog-based dosing, diagnosis or automatic treatment
is implemented. Zod strict objects reject extra fields; limits are 30 medication
rows and 64 KB encoded medication content. Name and dose are required; the other
properties can be empty when the doctor has not entered them.

### Original and correction semantics

- Draft edits use their own prescription revision, independent from the existing
  visit/form revisions. Request keys provide safe retries after a lost response;
  reusing a key with different content or submitting a stale revision yields 409.
- Existing `ClinicalService.complete` freezes the structured original **in the same
  transaction** as visit completion. It captures the old text, clinic and patient
  print fields and original responsible doctor. Branch locking serializes saves
  against completion: a successful save is included; a later save is rejected.
- After completion the original cannot be updated or deleted, including via raw
  ORM writes. Corrections are separate complete replacement snapshots with a
  reason, author and time. Printing shows the original and dated corrections
  explicitly, rather than silently replacing history.
- `Visit.prescription` and `VisitCorrection` are retained. Existing text-only visits
  display and print without backfill. A first later structured correction creates
  an empty structured original containing that visit's original text. **Historical
  print metadata that was never captured previously cannot be reconstructed**;
  legacy-only visits use the existing current clinic/patient metadata until such a
  baseline is captured. Original Visit text is never rewritten by this feature.
- Results remain separate append-only records and can arrive after completion;
  they do not reopen or alter the finalized visit or its medical form.

### Order state machine

| Current         | Allowed manual transition                                                |
| --------------- | ------------------------------------------------------------------------ |
| Draft           | Requested, cancelled                                                     |
| Requested       | Sent, cancelled                                                          |
| Sent            | Cancelled                                                                |
| Result received | Reviewed (requires a result and review comment), cancelled               |
| Reviewed        | No manual transition; an additional result returns it to result received |
| Cancelled       | None                                                                     |

A result may be appended to requested, sent, result-received or reviewed orders.
It changes the state to result received. Draft/cancelled orders reject results.
Order name/kind/details become immutable when first requested. Later results and
review comments are preserved in history. **Sent means a permitted employee
recorded manual dispatch**; no network delivery is attempted or claimed.

## API

Base: `/api/organizations/:org/clinic/:branch/visits/:visit`.
All routes authenticate the current session and verify active tenant access,
branch membership and Visit scope on the server. They explicitly accept only
ClinicOS organizations; platform-owner accounts cannot use these clinical routes.

| Method / suffix                      | Purpose / body                                                                                                         |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| GET `prescription`                   | Original, all draft/correction snapshots, current revision, legacy text, print context, completion flag                |
| GET `prescription/print`             | Same guarded data with a print-preview audit event                                                                     |
| PATCH `prescription`                 | Draft: `{requestKey, revision, items}`                                                                                 |
| POST `prescription/corrections`      | Completed visit: `{requestKey, revision, items, reason}`                                                               |
| GET `orders`                         | Visit orders with results/events and ordinary scoped attachment choices                                                |
| POST `orders`                        | `{requestKey, kind, title, details}`; creates a draft                                                                  |
| PATCH `orders/:order`                | `{requestKey, revision, kind, title, details}`; current draft only                                                     |
| PATCH `orders/:order/status`         | `{requestKey, revision, status, comment}`                                                                              |
| POST `orders/:order/results`         | `{requestKey, revision, text, attachmentId: UUID or null, comment}`                                                    |
| GET `orders-administration`          | Only `{id,status,revision,createdAt,updatedAt}`; no clinical title, kind, details, prescription, result, file or event |
| POST `orders/:order/manual-dispatch` | `{requestKey,revision}`; requested → sent; returns only ID/status/revision                                             |

Kinds: `lab`, `xray`, `ultrasound`, `ct`, `mri`, `other`.
States: `draft`, `requested`, `sent`, `result_received`, `reviewed`, `cancelled`.
IDs and idempotency keys are UUIDs. Every write uses strict contracts from
`packages/contracts/src/clinical-documents.ts`. Same-payload retries do not append
another change, order, event or result. The current row may be returned for an
already accepted order transition, so callers reload authoritative state.

### Authorization and files

- Reading clinical documents/print requires `clinical.manage`, with
  `clinical.mental.read` for restricted visits. Prescription writes additionally
  require `prescriptions.manage`; order/result writes require `orders.manage`.
  Transitioning to sent also requires `orders.dispatch`, including via the
  clinical status endpoint.
  Restricted writes also require `clinical.mental.write`.
- Secretary accounts have no clinical access. Administrative read requires
  `queue.manage`; manual dispatch also requires `orders.dispatch`. The
  administrative endpoint does not return clinical events or their snapshots.
- Existing ClinicOS clinical roles receive the document grants in the additive
  migration. New doctor roles get them at creation. Receptionist gets manual
  dispatch, not clinical permissions. The shared permission registry, translated
  labels and default-role builder changed because ClinicOS uses that builder;
  no other product UI or API workflow was changed. Document routes refuse other
  systems even when a shared default role contains one of these grant names.
- Ordinary results reuse `ClinicalAttachment` storage/download authorization:
  PDF, PNG or JPEG, maximum **18,000 bytes** in this version. The doctor can upload
  or select an existing private file inside the order card. Server linking
  verifies organization **and** branch **and** patient. File signatures and
  size are checked by the existing upload service; the secretary cannot download.
- **Restricted visits never accept an attachment ID**, including an otherwise
  valid patient attachment. Their UI hides upload/selection/download, returns no
  attachment choices, and stores protected text results instead. Restricted file
  storage/authorization is deferred as requested. Ordinary attachment storage is
  not presented as a restricted storage solution.
- The existing owner export includes the five new models. Existing owner-only,
  branch-access and psychiatric read checks also govern these records; an owner
  without psychiatric read permission cannot export an organization containing
  restricted visits. No unauthenticated export or clinical secretary export was
  added.

## Workspace and printing

`ClinicalDocumentsPanel` composes prescription and order editors inside the
existing Doctor Workspace and previous-visit dialog. `OrderAdministration`
provides only generic status/dispatch inside the reception schedule. These panels
are enabled **only for ClinicOS**. Existing queue, dynamic medical form autosave,
legacy prescription, follow-up, inventory consumption and billing remain in use.

Prescription/order saves are explicit. Loading/empty/error/retry/conflict and
pending-change messages are Arabic. Unacknowledged input remains in memory on a
failed request; retry retains the request key. Navigation, completion and next
patient are blocked while new document inputs or an upload/save remain pending.
Refreshing warns before discarding unconfirmed input; after refresh only the last
server-confirmed draft is restored. No new patient data is stored in browser
localStorage. Unconfirmed input does not survive force-closing the browser.

The existing shared print sheet renders escaped Arabic medication fields plus
clinic, original physician, patient/file/age and date. It fetches the same guarded
server data before enabling printing. Legacy text and historical corrections
still print. The sheet uses a body portal and print-only isolation so the long
workspace cannot create extra blank PDF pages or print unrelated clinical
controls. This small shared print fix also benefits existing receipts; receipt
behavior remains covered by the existing suite. Existing font, RTL, themes,
icons and component tokens are retained; no product redesign was made.

## Integration ports

`ClinicalIntegrationAdapter` (order dispatch) and
`PrescriptionIntegrationAdapter` (future pharmacy submission) are typed ports.
Their context includes tenant, branch, patient, visit and actor. **There is no
registered adapter and no save, print or status action invokes them.** A future
integration must add its own scoped authorization, delivery receipts, retries,
consent policy and restricted-data controls; a manual sent event is not a
provider delivery receipt.

## Migration and verification

`202611160001_clinical_documents` adds five tables, composite scope constraints,
indexes, immutable-history/status triggers and ClinicOS-only role-grant upgrades.
It adds no destructive operation, does not remove Visit fields, and does not
backfill or redistribute existing clinical records. Applied only to local
synthetic development and test databases using the project's canonical migration
runner. Do not use `prisma db push` or edit an applied migration.

Verification used only synthetic data and isolated local `_demo`/`_test` databases on 2026-11-13. No production deployment or merge.

| Check                                                        | Actual result                                                                                                                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma 6.19.3 generate                                       | Passed                                                                                                                                                                      |
| Canonical development/test migration                         | Applied; migrations current                                                                                                                                                 |
| Complete unit/component/integration suite                    | **258 passed, 0 failed**, 24 files                                                                                                                                          |
| Focused document/API/export checks after the final assertion | **16 passed, 0 failed**                                                                                                                                                     |
| TypeScript (`npm run typecheck`)                             | Passed                                                                                                                                                                      |
| API TypeScript build                                         | Passed                                                                                                                                                                      |
| Next.js production build                                     | Passed                                                                                                                                                                      |
| Desktop/mobile complete E2E                                  | Complete run: **57 passed, 1 failed** (PDF test media setup); corrected affected journey rerun: **2/2 passed**. All **58 distinct cases** verified, no unresolved failures. |
| Corrected-media PDF/document journey rerun                   | **2 passed, 0 failed** (desktop + mobile)                                                                                                                                   |
| Original / corrected / legacy PDF                            | All three are **one A4 page**; inspected PDF output and Arabic content                                                                                                      |
| Visual review                                                | Desktop and mobile, light/dark/glass/glass-dark; focused cards plus full workspace and private text-result images                                                           |

The first browser regression run found that a legacy navigation warning had been
changed; its original wording was restored, with the document warning kept
separate. A later added PDF assertion initially ran with explicitly emulated
screen media; the test now switches to print media for each PDF and restores
screen media afterwards. The corrected complete prescription journey passed on
both devices. Test correction does not bypass printing authorization or remove
its page-count checks.

The complete browser suite also exercises the existing ClinicOS visit, dynamic
forms/specialty snapshots, reception, accounts/receipts, settings, waiting display,
login, branch scope and shared-product regressions. Screenshot-only focused
captures hide fixed app chrome while capturing the component, without changing
runtime application styles. Their temporary synthetic session was revoked.

Review images and PDFs are delivered separately under
`/workspace/clinicos-review/clinical-documents`, including:

- `prescription-page.png`, `prescription-correction-page.png`, `legacy-prescription-page.png`;
- `desktop-order-focus-{light,dark,glass,glass-dark}.png` and mobile counterparts;
- `desktop-prescription-focus-{light,dark,glass,glass-dark}.png` and mobile counterparts;
- complete-workspace captures, restricted text-result captures and the three PDFs.

Remaining intentional scope: restricted file attachments and real external
lab/pharmacy delivery are deferred. Ordinary attachment size/type limits are
unchanged. Unconfirmed browser input requires explicit save and a warning is
shown before navigation/refresh; only confirmed server data is restored after a
refresh. No legacy clinical data was rewritten.

## Changed files

- `README.md`
- `apps/api/src/app.ts`
- `apps/api/src/clinic-service.ts`
- `apps/api/src/clinical-documents-core.ts`
- `apps/api/src/clinical-documents.ts`
- `apps/api/src/service.ts`
- `apps/api/src/workspace-tools.ts`
- `apps/web/app/clinic/clinic.css`
- `apps/web/app/clinic/clinical-documents-panel.tsx`
- `apps/web/app/clinic/clinical-orders.tsx`
- `apps/web/app/clinic/documents-types.ts`
- `apps/web/app/clinic/order-administration.tsx`
- `apps/web/app/clinic/prescription-editor.tsx`
- `apps/web/app/clinic/prescription-lines.tsx`
- `apps/web/app/clinic/print-sheet.tsx`
- `apps/web/app/clinic/queue.tsx`
- `apps/web/app/clinic/shared.tsx`
- `apps/web/app/clinic/use-document-intent.ts`
- `apps/web/app/clinic/visit-editor.tsx`
- `apps/web/app/clinic/visit-history-dialog.tsx`
- `apps/web/app/clinic/workspace.tsx`
- `docs/API.md`
- `docs/CLINICAL_DOCUMENTS.md`
- `docs/DYNAMIC_DOCTOR_WORKSPACE.md`
- `docs/SPECIALTY_MEDICAL_TEMPLATES.md`
- `packages/contracts/src/clinical-documents.ts`
- `packages/contracts/src/index.ts`
- `packages/localization/src/index.ts`
- `prisma/migrations/202611160001_clinical_documents/migration.sql`
- `prisma/schema.prisma`
- `tests/clinical-documents.test.ts`
- `tests/e2e/clinical-documents.spec.ts`

No existing Visit column, clinical record, patient, payment, attachment, workflow or historical documentation file was deleted.

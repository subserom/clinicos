# Native system connections and clinical handoffs

Branch `feat/clinicos-finalization`, based on `c9d9dda`. Review date: 2026-11-15
(Baghdad). The owner explicitly authorized connecting the systems after the
previous decision to defer integration. This increment connects existing tenants
inside this deployment; it does not install a third-party lab/pharmacy network,
PACS, medical decision support or a second application.

## تشغيل الربط

1. مالك المختبر يفتح **الإعدادات ← ربط الأنظمة** بالموقع والاختصاص المطلوب، أو مالك
   الصيدلية يفتح الإعدادات بموقع الصيدلية، وينشئ رمز ربط مؤقتاً.
2. يشارك الرمز مع مالك العيادة المقصودة. الرمز خاص، صالح لساعة ويُستخدم مرة واحدة.
3. مالك العيادة يفتح **إعدادات موقع العيادة ← ربط الأنظمة**، يدخل الرمز، يراجع اسم
   الجهة والموقع، ثم يؤكد الربط. كل موقع يحتاج ربطه الخاص.
4. الطبيب يعتمد طلب الفحص، أو يكمل الزيارة ويحفظ وصفتها. من مساحة الطبيب يفتح
   **إرسال طلب أو وصفة إلى جهة مرتبطة** ويختار المستند والجهة ويؤكد مشاركة بياناته.
5. في LabOS، التحويل يظهر ضمن الوارد. المختص المخوّل يطابق الخدمة من قائمته ويؤكد
   إنشاء طلب الفحص وفاتورته المحلية. يكمل الفحص ويعتمد التقرير من المسار الموجود،
   ثم يرسل النتيجة المعتمدة للطبيب. النتيجة ترجع لنفس الطلب والزيارة، حتى بعد إكمال
   الزيارة، ويظهر إشعار وصول فعلي للمستخدم المخوّل.
6. في PharmaOS، الصيدلي يستلم الوصفة ويراجع تعليمات الطبيب. ينجز البيع بالطريقة
   المعتادة مع اختيار عميل التحويل، ثم يختار فاتورة البيع ويؤكد ارتباطها بالوصفة.
   الطبيب يرى اكتمال الصرف عند تحديث التحويلات؛ لا يُنشأ إشعار نتائج مختبر لوصفة.

لا يُخصم مخزون عند إرسال أو استلام الوصفة، ولا تُحتسب جرعات أو كميات تلقائياً.
قبول طلب المختبر ينشئ مستحقاً محلياً بسعر إصدار الخدمة المختار، بدون تسجيل قبض أو
دفع بعيادة الطبيب. إيقاف الربط يمنع التداول الجديد، ولا يحذف السجلات التي وصلت
للجهة الأخرى. إلغاء التحويل لا يلغي تلقائياً فحص المختبر أو فواتيره المحلية.

## Scope, pairing and privacy

- Owner-only pairing uses current authenticated membership and exact branch
  scope. The recipient owner issues a cryptographically random code in the UI;
  the server stores its SHA-256 digest only. Preview identifies the intended
  target; confirmed redemption consumes the code once. No public tenant directory,
  email delivery or guessed phone/name-based pairing. Codes never enter audit or
  portable exports. Fresh-code setup is available after a confirmed issue.
- Connections are directional: clinical branch → exact pharmacy branch or exact
  lab branch/specialty. One active pair per branch/kind/specialty. Either owner
  may revoke; reactivation requires a fresh invitation/connection. Source and
  recipient subscriptions, active branches, systems, specialties and configured
  complex departments are rechecked for new handoff actions.
- Source is ClinicOS or a ClinicOS+ doctor department. Recipients are PharmaOS,
  LabOS, or the corresponding enabled ClinicOS+ pharmacy/lab department. Existing
  internal `ComplexReferral` flows remain separate and unchanged; no inference or
  backfill converts their historical records into these visit-linked handoffs.
- Existing clinical read/order/dispatch/prescription permissions govern sending;
  a secretary cannot read or send clinical transfer content. Lab reception gets
  only reference/status metadata, never the payload or result. Accepting and
  matching a lab service additionally needs clinical lab access; publication
  requires `lab.approve`. Pharmacy reception requires `pharmacy.sell` to receive
  the prescription and attest the checkout. Platform-owner sessions are denied.
- Payload is a fixed snapshot of name, sex, recorded age/unit, doctor name, and
  selected order title/details or current finalized prescription items/legacy
  text. No full patient history, diagnosis panel, allergy history, phone/address,
  original file number or private attachment is sent automatically.
- Restricted psychiatric visits are refused even for a source user who can read
  them: recipient products do not yet provide equivalent privacy grants. A later
  restriction hides the old handoff inbox payload and excludes it from connection
  exports; it cannot undo records already legitimately received locally.
- No file URLs or storage keys cross tenants. Approved textual/structured lab
  results are returned; private file transfer remains deferred until a separately
  authorized cross-tenant storage mechanism exists. Original ordinary and legacy
  attachment paths retain their current authorization unchanged.

## State and preservation

`sent → accepted → completed`, or `sent → rejected/cancelled`; an accepted handoff
may be cancelled by its source without deleting recipient records. An accepted
pharmacy handoff can also be rejected by its recipient before completion.

Sending requires an unchanged order/prescription revision. A draft order must
first be requested. Finalized prescription originals and separately saved
corrections are preserved; a transfer snapshots the current confirmed revision.
Pharmacy completion rejects a superseded prescription, another patient's invoice,
an invoice from another branch/tenant, an invoice predating the handoff, an
already linked invoice, or an invoice with returns. No dose-to-quantity inference,
automatic substitutions, price sync, invoice rewrite or extra stock deduction.

Lab acceptance reuses `LabReporting.createInTransaction`, including service
snapshot validation, local invoice and existing reporting/approval rules. The
recipient explicitly selects a published service; no automatic clinical matching.
Lab/analyses route to pathology; x-ray/ultrasound/CT/MRI route to radiology. An
explicit `other` examination can use an owner-linked dental/optics/other lab scope.

Only an approved/delivered report can be published. Publication atomically appends
`ClinicalOrderResult` and its normal `result.received` event, updates the original
order, freezes a response snapshot on the transfer and marks it completed.
Existing per-user read/archive notifications consume that actual result event.
Field labels, selected option meanings and measurement units come from the saved
lab template, with no interpretation. No result truncation or rewriting of a
completed visit/form/prescription. The full approved structured report snapshot is
retained in the protected transfer response; its formatted text is visible in the
original doctor's result card.

Cross-branch mutations first lock affected **complex** organizations in sorted
order, matching existing complex management/clinical transactions, then lock the
two branches in sorted order and commit atomically. Specialist pharmacy/lab
writers use the same helper. Standalone organizations retain their existing branch-only serialization.
Complex coordination uses `FOR NO KEY UPDATE`, leaving implicit organization
foreign-key reads available while serializing complex writers. A real concurrent
PostgreSQL test holds a complex edit, verifies the handoff waits before locking
either endpoint, and proves unrelated standalone branch work can finish. A second concurrent
test proves organization FK audit inserts remain available during a handoff. Stable request keys/hashes provide retry safety after lost replies;
versions detect concurrent updates. Unique active-document indexes prevent a
second active lab delivery or the same prescription revision being sent twice.
Patient contact reuse is explicit to the same connection + source patient ID;
there is no merging by name/phone. Confirmation records retain actor and time.

## Tables and migrations

Two additive migrations: `202611250001_system_connections`,
`202611250002_connection_integrity`. Existing data/columns are not migrated or
removed; the second adds guards without editing an already applied migration.

```mermaid
erDiagram
  Branch ||--o{ SystemConnectionInvite : recipient_issues
  SystemConnectionInvite ||--o| SystemConnection : consumed_once
  SystemConnection ||--o{ SystemTransfer : scoped_pair
  ClinicalOrder o|--o{ SystemTransfer : lab_request_snapshot
  ClinicPrescription o|--o{ SystemTransfer : finalized_revision_snapshot
  SystemTransfer ||--o{ SystemTransferEvent : immutable_metadata
  SystemTransfer o|--o| LabRequest : local_reporting_workflow
  SystemTransfer o|--o| SystemInvoice : pharmacy_attestation
  ClinicalOrder ||--o{ ClinicalOrderResult : approved_return
```

Composite FKs bind both connection endpoints, source visit/patient/document,
recipient request/specialty/contact/invoice. Snapshot identity/payload cannot be
updated, terminal transfers cannot change/delete, and event rows are append-only.
Event insert guards verify the actor-side tenant/branch is an actual endpoint.
Owner audit entries in both branches contain action/target/outcome/time/actor,
not prescription text, indications, results, codes or hashes. Explicit owner
export additions omit pairing secrets/idempotency fields and apply current visit
privacy to handoff payloads.

## API

Session, tenant/branch checks and existing Origin/CSRF controls apply throughout.
UUID IDs, strict Zod bodies and ordinary body limits remain. 409 means stale
revision/state or conflicting replay; do not silently overwrite or recreate.

Owner base: `/api/organizations/:org/connections/:branch`.

| Route               | Purpose / body                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------------- |
| GET base            | Scoped safe connection list; clinical/recipient roles can see permitted connection metadata.         |
| POST `/invitations` | Recipient owner: `{requestKey,code,kind,specialty?}`. One-hour code, returned to issuing owner only. |
| POST `/preview`     | Owner: `{code}` → intended recipient name, kind, specialty.                                          |
| POST `/accept`      | Clinical owner: `{code,requestKey,confirmed:true}`.                                                  |
| POST `/:id/revoke`  | Either owner: `{confirmed:true}`; repeat is safe.                                                    |

Doctor base: `/api/organizations/:org/clinic/:branch/visits/:visit/transfers`.

| Route              | Purpose / body                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------- |
| GET base           | Only this visit's permitted handoffs.                                                             |
| GET `/connections` | Active outgoing destination choices.                                                              |
| POST base          | `{requestKey,connectionId,orderId?,prescription?,revision,confirmed:true}`; exactly one document. |
| POST `/:id/cancel` | `{requestKey,version}`; preserves recipient's local records/charges.                              |

Recipient base: `/api/specialist/:system/:branch/transfers`; LabOS additionally
requires `?specialty=...` on all endpoints.

| Route                | Purpose / body                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------- |
| GET base             | Latest 100 permitted branch/specialty handoffs, with clinical payload redaction.               |
| POST `/:id/accept`   | Lab: `{requestKey,version,serviceVersionId,confirmed:true}`; pharmacy: `{requestKey,version}`. |
| POST `/:id/reject`   | `{requestKey,version}`.                                                                        |
| POST `/:id/publish`  | Lab approver: `{requestKey,version}`; publishes saved approved values only.                    |
| POST `/:id/complete` | Pharmacy: `{requestKey,version,invoiceId,confirmed:true}`; documents normal checkout.          |

Existing optional third-party integration interfaces remain extension ports.
Native same-database routing uses the shared connection/transfer boundary; there
is no unused fake external adapter or claimed remote HTTP delivery.

## Shared changes and deliberate limits

The existing ClinicOS+ doctor view now enables the same document components, API
and result-notification guards with identical clinical/branch/privacy permission
checks. Standalone pharmacy/lab clinical routes remain refused. Reporting logic,
shared reception, subscriptions, passwords **4–12**, themes/Cairo/Lucide/RTL,
legacy attachments and all existing workflows are retained. No full history,
financial balance or local stock is synchronized across organizations.

Future scope: private cross-tenant file delivery, third-party/device/PACS adapters,
stock reservations, partial dispensing and notification of later pharmacy returns,
recipient report-correction/version delivery after a completed handoff, and more
than the latest 100 inbox rows with pagination. Current completed snapshots stay
immutable; additional examinations use a new order. Production storage/security,
restore verification and public-launch authentication gates are unchanged.

No merge or deployment. Final check counts, discovered issues, images and changed
file manifest are appended after the final verification run.

## Changed files and preserved behavior

[Complete implementation/documentation manifest](SYSTEM_CONNECTIONS_FILES.md).
Native pairing/source/recipient controllers and shared scope/lock/report helpers
are separate files. Clinic documents gain a reusable transfer panel; owner
pairing is shared between clinic and recipient settings; recipient inbox loading
and each inbox row are separate components. The main workspaces only mount them.

`LabReporting.create` delegates to its extracted transaction method so native
acceptance reuses the original catalog snapshot, invoice and clinical reporting
validation. `SpecialistController.locked` shares the new lock helper solely to
coordinate complex departmental writes with native cross-branch handoffs. Its
public routes, grants and payloads remain unchanged. No old page/component/icon,
style, clinical history, payment, subscription or patient data was removed.

ClinicOS+ doctor document and result-notification guards were widened from
ClinicOS-only to the existing two clinical system types; active membership,
branch, clinical/mental-health and document grants remain mandatory. Standalone
PharmaOS/LabOS cannot use source clinical routes. All four existing appearance
combinations and RTL/Cairo/Lucide are reused. No password, MFA, recovery, dependency
or production-configuration change was made.

## Final verification

The final application build includes the complex lock-order/FK compatibility
repair. Only tests, documentation and review evidence were added afterwards.
All data used was clearly synthetic. Logs and 48 review PNGs are committed under
[review/system-connections/](review/system-connections/).

| Check                                                         | Actual result                                                                                                  |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Complete unit/component/integration suite after final changes | **348 passed, 0 failed**, 34 files, 117.78s. Includes 13 connection/transfer/format/concurrency cases.         |
| Complete final Playwright inventory                           | **86 passed, 0 failed, 0 skipped**, 9.7m, two isolated browser workers: **39 desktop + 39 mobile + 8 tablet**. |
| Earlier complete browser run before the final locking repair  | **86 passed, 0 failed**, 16.1m, one worker. Kept as history, not added to the final distinct-case count.       |
| Focused handoff/locking verification                          | **11 passed, 0 failed** before the two additional complex-recipient cases in the final complete suite.         |
| TypeScript API/web/tools                                      | Passed.                                                                                                        |
| API build                                                     | Passed.                                                                                                        |
| Next.js production build                                      | Passed, optimized bundle and 12 prerendered pages.                                                             |
| Prisma 6.19.3 generate                                        | Passed for all new models.                                                                                     |
| Canonical synthetic dev/test migration                        | Both additive migrations applied; existing records retained.                                                   |
| Fresh migration test                                          | **30 fresh migrations passed**, unchanged second run passed, disposable local database only.                   |
| Diff validation                                               | `git diff --check` passed.                                                                                     |

| Flow                                                                  | Verified scope                                                                                                                                                                                                                                |
| --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ClinicOS → LabOS → original completed visit + result notification     | Real separate-session UI journey on desktop/mobile/tablet; approved original results only; lost dispatch response and same-key retry.                                                                                                         |
| ClinicOS → PharmaOS → ordinary checkout → completed dispensing status | Real separate-session UI journey on all three sizes; physician-entered dose retained; actual stock falls once on normal checkout.                                                                                                             |
| ClinicOS+ doctor → linked radiology                                   | Scoped MRI handoff/API case, plus complete existing complex UI regression.                                                                                                                                                                    |
| ClinicOS → ClinicOS+ lab/pharmacy departments                         | Explicit API pairing/acceptance cases for both departments using existing specialist authorization. Dedicated new cross-tenant UI journeys use standalone recipients; departmental UI is shared and retains its existing regression coverage. |
| Psychiatry/reception/tenant/branch isolation                          | Source denial, recipient redaction, later-privacy filtering, protected exports, foreign account/branch denial and full existing clinical privacy E2E.                                                                                         |
| Replay/immutability/revocation                                        | Simultaneous same-key dispatch/acceptance, one local invoice/result, changed-key/body conflict, stale version, terminal snapshot/event guards and blocked new delivery after revocation.                                                      |
| Complex concurrency                                                   | Real PostgreSQL row locks, NOWAIT independent branch access, and concurrent organization-only FK audit insert. No mocked database.                                                                                                            |
| Legacy behavior                                                       | All existing clinic/reception/doctor/forms/report/CSV/finance/attachment/print/owner/specialist and complex journeys passed in the complete final browser suite.                                                                              |

Initial development checks exposed an invalid synthetic membership nested-create
fixture and a notification assertion expecting a clinical title where the
existing notification intentionally returns a generic label; the tests were
corrected to the real model and protected response. Initial browser checks found
that the publication control was absent in the opened report view, and a test
selected a finalized prescription before completion had confirmed its remount.
The inbox now remains available in the lab report view; tests wait for confirmed
visit completion. Typecheck found the optional workspace-system guard and report
specialty indexing, both corrected before the final build. Concurrent review
identified the legacy complex/native lock ordering; the shared helper and two
real database tests verify the final repair. The FK test explicitly targets an
organization-only audit write, separate from the branch deliberately locked by
the handoff. No permission, immutable history or rate-limit check was weakened.

Manually inspected desktop light and mobile dark captures. Every new captured
variant asserts no horizontal body overflow. Screenshot-only styles hide fixed
chrome while capturing a scrolled component; runtime application CSS is unchanged.

| Screen                      | Desktop                                                                                                                                                                                                                                                                                        | Mobile                                                                                                                                                                                                                                                                                             | Tablet                                                                           |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Doctor lab handoff          | [Light](review/system-connections/desktop-doctor-transfer-light.png), [dark](review/system-connections/desktop-doctor-transfer-dark.png), [glass](review/system-connections/desktop-doctor-transfer-glass.png), [dark glass](review/system-connections/desktop-doctor-transfer-glass-dark.png) | [Light](review/system-connections/mobile-doctor-transfer-light.png), [dark](review/system-connections/mobile-doctor-transfer-dark.png)                                                                                                                                                             | [Light](review/system-connections/tablet-doctor-transfer-light.png)              |
| Lab incoming                | [Light](review/system-connections/desktop-lab-incoming-light.png), [dark](review/system-connections/desktop-lab-incoming-dark.png)                                                                                                                                                             | [Light](review/system-connections/mobile-lab-incoming-light.png), [dark](review/system-connections/mobile-lab-incoming-dark.png)                                                                                                                                                                   | [Light](review/system-connections/tablet-lab-incoming-light.png)                 |
| Pharmacy incoming           | [Light](review/system-connections/desktop-pharmacy-incoming-light.png), [dark](review/system-connections/desktop-pharmacy-incoming-dark.png)                                                                                                                                                   | [Light](review/system-connections/mobile-pharmacy-incoming-light.png), [dark](review/system-connections/mobile-pharmacy-incoming-dark.png), [glass](review/system-connections/mobile-pharmacy-incoming-glass.png), [dark glass](review/system-connections/mobile-pharmacy-incoming-glass-dark.png) | [Light](review/system-connections/tablet-pharmacy-incoming-light.png)            |
| Doctor prescription handoff | [Light](review/system-connections/desktop-doctor-prescription-transfer-light.png)                                                                                                                                                                                                              | [Light](review/system-connections/mobile-doctor-prescription-transfer-light.png)                                                                                                                                                                                                                   | [Light](review/system-connections/tablet-doctor-prescription-transfer-light.png) |

Before: manual dispatch documentation and separate departmental workflows, with
no standalone tenant handoff back to the original visit. After: owner-paired
native delivery, approved lab return/notification, and explicit pharmacy checkout
attestation, with preserved local histories and financial boundaries.

Demo journeys are verified. This does not certify public production readiness.
Non-failing pg8 same-client concurrency deprecation warnings remain documented;
no dependency upgrade was introduced. Live S3/provider validation, production
restore/security/privacy review, MFA/recovery and cross-tenant private files are
not claimed as completed. No default-branch merge or production deployment.

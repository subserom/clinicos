# ClinicOS reports, overview and personal notifications

Step six on `feat/clinicos-finalization`, based on `5c4668e`. The existing
prescriptions, clinical orders, form engine, doctor workspace, reception,
authentication and branch scopes remain in use. No new application was created.
Password policy remains **4–12**. Verification uses synthetic data only.

## Indicator definitions

Every report belongs to the **selected organization and branch**. A permitted
organization-wide user does not implicitly aggregate other branches. Money is
integer **IQD**; displayed dates/times use **Asia/Baghdad**.

| Indicator                       | Source and calculation                                                                          | Period / method scope                                                              |
| ------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| Received cash                   | Sum `ClinicPayment.amount` by `receivedOn`                                                      | Inclusive selected days; selected method                                           |
| Paid expenses                   | Sum `ExpensePayment.amount` by `paidOn`                                                         | Inclusive selected days; selected method                                           |
| Net receipts                    | Received minus paid expenses                                                                    | Same selected days and method on both sides; not accounting profit                 |
| Patient receivables             | Completed visible Visit fees minus discounts minus **all** linked receipts                      | Current balance across all dates and methods; independent indicator                |
| Clinic liabilities              | All expense amounts minus **all** expense payments                                              | Current balance across all dates and methods; independent indicator                |
| Expense payments without method | Sum payment amount where method is NULL in the selected days                                    | Separate explanatory indicator, independent of selected method                     |
| Completed visits                | Number of visible completed Visit records                                                       | Completion timestamp inside the selected Baghdad interval                          |
| Unique patients                 | Distinct patient IDs among those visits                                                         | Same completion interval; a patient counts once                                    |
| New patients                    | Unique patients whose first **visible completed visit at this branch** lies inside the interval | Based on visit history, never registration date                                    |
| Returning patients              | Unique patients with a visible completed visit before the interval                              | Unique patients minus new patients                                                 |
| Return visits                   | Individual visits whose history ordinal is greater than one                                     | Includes repeated visits within the same period; different from returning patients |
| Average waiting time            | Mean `(QueueEntry.startedAt − arrivedAt) / 60,000`, rounded once to 0.1 minute                  | Completed visits in the interval with both timestamps and start ≥ arrival          |
| Valid / missing wait samples    | Valid timestamp-pair count / remaining completed visits                                         | Missing or reversed timing is unavailable, never fabricated as zero                |
| Today's operations              | Today's bookings, waiting queue, completed visits, ongoing longest wait                         | Explicitly separate from report period; ongoing wait is arrival → now              |
| Registered files                | Count of patient files in the selected branch                                                   | All-time registration inventory, distinct from patients who visited                |

For equal completion timestamps, the stable visit ID breaks the tie when
identifying the first visit. A patient may be new to this branch while having
visits in another branch. Patients without any completed visit do not enter the
new/returning cohort. Drafts do not count as completed visits.

### Exact filter semantics

- `from` and `to` are ISO calendar days, both inclusive. Timestamp-based activity
  queries use `[from 00:00 +03:00, day-after-to 00:00 +03:00)`; date-only payment
  fields compare their recorded ISO days directly. `createdAt` does not determine
  receipt/payment recognition. Report intervals support up to **366 days** and
  reject invalid/reversed dates. Existing accounts management retains its prior
  valid date-range support.
- `method=all|cash|card|transfer|unrecorded` applies to **both sides of cash flow**.
  It does not filter clinical visits, patient cohorts or wait statistics. Receipt
  methods were already recorded. Expense-payment methods are now optional: old
  records remain NULL, and are included by `all` or `unrecorded`, excluded by a
  named method. The UI shows the period's unrecorded-method total so comparisons
  do not silently assume cash. No historical method was inferred/backfilled.
- New ClinicOS expense-payment entry records the explicitly selected method.
  Older clients and inventory-purchase payments can continue omitting it; those
  payments remain unrecorded. Reusing a payment request key with a different
  method is rejected just like changing its amount/date.
- The current patient/clinic debt cards ignore both date and method. Existing
  accounts ledgers for visit balances, expense obligations, payroll and inventory
  remain management lists with current balances. The `ledger` tab selects those
  lists; it does not restrict the all-category cash summary. The receipt list and
  receipt totals use the date/method filter. Reports provide the exact combined
  period transaction ledger for CSV comparison.
- The overview's principal indicators, patient metrics and daily chart use the
  selected report interval. Today's operational queue and registered-file totals
  are labeled independently. Compatibility API fields `receivedToday` and
  `receivedMonth` keep their explicit today/month-to-date intervals, using the
  selected payment method; they are not substituted for the main period totals.
- `finance`, report summaries and report ledgers reuse the same query helpers.
  Read-only `RepeatableRead` transactions keep rows and totals coherent inside
  each finance/report response. Concurrent real payments can naturally make two
  requests taken at different moments differ.

## Authorization, psychiatric privacy and export

All new routes authenticate the session, enforce active tenant access and active
branch membership, reject platform-owner clinical access, and accept **ClinicOS
only**. Existing `clinical.manage` and `finance.manage` grants are reused.

- Clinical metrics and visit CSV require `clinical.manage`. Financial metrics and
  cash-flow CSV require `finance.manage`. Missing capabilities return null sections
  and suppress their UI, rather than publishing unauthorized zero-valued metrics.
- Restricted visits enter financial/clinical reports only when the actor has
  **both** `clinical.manage` and `clinical.mental.read`. This also governs their
  linked receipts and current receivable balance. Finance-only users cannot gain
  psychiatric access through a finance grant. Non-permitted historical visits are
  excluded **before** computing first visits/cohorts; statistics therefore cannot
  reveal a hidden earlier psychiatric visit.
- Reports and their CSV contain authorized patient identity, payment/expense
  descriptions, dates, amounts and visit references as applicable. They never
  select prescriptions, diagnoses, order names/details, result text, attachments
  or clinician result comments. A notification link opens the existing scoped
  Visit/Order API; changing IDs in a link does not bypass server authorization.
- The existing organization-wide owner backup/export remains owner-only and
  retains its psychiatric-read requirement when restricted visits exist. It
  includes the clinical records as before. Personal notification states are not
  added to that organization-wide export, preventing export of other users'
  read/archive preferences.
- CSV uses the same normalized date/method filters and scoped dataset as the
  displayed report, with all matching records, not an unrelated balance list.
  Headers, records and empty results follow the selected report kind. UTF-8 BOM,
  quoted cells, doubled quotes and CRLF boundaries support Arabic spreadsheet
  import. Untrusted strings beginning with formula operators (including leading
  whitespace/control/format characters) are prefixed with an apostrophe. Real
  numeric values, including negative net expense movement, remain numeric.

The shared finance endpoint is reused by ClinicOS+ accounts. Its pre-existing
visibility and default `method=all` behavior remain, while using the same cash
calculation helper. The optional expense-payment contract/column is additive;
no PharmaOS/LabOS workflow or interface was changed. The new overview, report
navigation, notification entry and method-entry UI are enabled for ClinicOS only.

## Notification source and personal state

Notifications reuse immutable **`ClinicalOrderEvent` IDs**. Fetching or polling
never creates notification events or state rows.

```mermaid
erDiagram
  ClinicalOrder ||--o{ ClinicalOrderEvent : changes
  ClinicalOrder ||--o{ ClinicalOrderResult : actual_results
  ClinicalOrderEvent ||--o{ ClinicNotificationState : personal_state
  User ||--o{ ClinicNotificationState : owns
```

- A result notification requires `action=result.received` **and a matching actual
  `ClinicalOrderResult`** referenced in the event snapshot, with matching
  organization, branch, visit, patient and order. Creating a draft, requesting a
  test, manually marking it sent, or an orphaned event snapshot does not announce
  a result. Idempotent result retries retain the same event ID and one notice.
- A separate administrative notification references the existing requested-order
  event. It contains only the generic approved-request title, ordinary patient
  identity and scoped target IDs. It does not contain the test name, results or
  clinical comments. It remains an event-history notification after dispatch;
  the administrative link shows current status. It does not imply external
  delivery and never sends email, SMS or an external message.
- Clinical notices require `clinical.manage`; restricted notices additionally
  require `clinical.mental.read`. Administrative notices require `queue.manage`
  **and** `orders.dispatch`. Reception sees ordinary administrative notices only;
  restricted events are suppressed entirely without clinical/psychiatric read.
- State uses `(userId,eventId)` as its primary key, with an organization/branch
  foreign key back to the event. Only the authenticated user's state is read or
  written. Unknown/foreign/now-unauthorized events cannot be marked. Permission
  revocation immediately filters subsequent API responses and target access;
  restoring permission preserves the user's earlier state.
- `readAt` and `archivedAt` are independent and survive refresh. Unarchiving does
  not clear read state. Repeated marking preserves the initial timestamp. GET
  does not mark as read. Lists replace current rows and use stable event keys;
  they do not append duplicates at each 15-second workspace refresh.
- Header unread count covers all permitted active categories. The panel count
  follows the selected category; archived notices never contribute to unread
  counts. Panel row totals follow both status/category and pagination.

The existing generic administrative order-status dialog remains available under
its prior metadata-only authorization. New result notifications do not expose
restricted results to reception through that dialog or any new notification,
report or CSV route. Opening a full visit/result rechecks clinical permissions.

## API

Base: `/api/organizations/:org/clinic/:branch`.

| Method / suffix                      | Request / response scope                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------- |
| GET `reports`                        | `from,to,method`; authorized financial/activity sections and daily series                         |
| GET `reports/export.csv`             | Same filters, `kind=cashflow                                                                      | visits`; kind-specific authorization; raw CSV download |
| GET `reports/export.csv?format=json` | Same guarded CSV and filename in JSON for the existing client transport                           |
| GET `overview`                       | `days=1                                                                                           | 7                                                      | 30`compatibility or`from,to,method`; ClinicOS report snapshot plus operational today data |
| GET `finance`                        | Existing `from,to,page,ledger`, plus optional method; shared recognition/balance calculations     |
| POST `expenses/:id/payments`         | Existing amount/date/request key, plus optional nullable method                                   |
| GET `notifications`                  | `status=active                                                                                    | unread                                                 | archived                                                                                  | all`, `category=all | clinical | administrative`, `page`, `limit` (1–50) |
| PATCH `notifications/:eventId`       | Strict partial `{read?:boolean,archived?:boolean}`, at least one; authenticated user's state only |

No result-notification creation endpoint exists. Results are added through the
existing protected clinical-order API and its immutable event transaction.

## Migration and data preservation

`202611170001_clinic_reports_notifications` adds nullable expense-payment method,
a composite event index, and `ClinicNotificationState` with scoped event/user
foreign keys and immutable identity. It makes no destructive migration, modifies
no historical payment values/methods, and creates no notification backlog rows.
Existing clinical events are naturally available under current permissions.
Applied only to local synthetic development/test databases with the canonical
migration runner. Do not edit an applied migration or use `prisma db push`.

## Verification and delivery

The new API tests cover partial receipts/payments, Baghdad midnight and leap-day
boundaries, invalid intervals/methods, first visits independent of registration,
missing/reversed timing, capability separation, tenant/branch/platform isolation,
CSV filter matching/formula escaping, real-result event linkage, idempotency,
per-user read/archive persistence and psychiatric permission revocation.
Component tests check hidden unauthorized sections, safe labels and explicit
filter/timing meanings. Real browser tests exercise CSV download, date/method
changes, notification refresh/archive/reload/link behavior, reception privacy,
psychiatric result/report/CSV denial, RTL and four existing themes on desktop
and mobile.

Verified on 2026-11-13 (Baghdad), using isolated local synthetic development/test databases.

| Check                                           | Actual result                                                                                                                                      |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma 6.19.3 generation                        | Passed                                                                                                                                             |
| Development/test canonical migration            | Applied; migrations current                                                                                                                        |
| TypeScript typecheck                            | Passed                                                                                                                                             |
| API build                                       | Passed                                                                                                                                             |
| Next.js production build                        | Passed                                                                                                                                             |
| Complete unit/component/integration suite       | **287 passed, 0 failed**, 26 files                                                                                                                 |
| New report/notification API cases               | **26 passed**, included above                                                                                                                      |
| New component cases                             | **3 passed**, included above                                                                                                                       |
| New desktop/mobile report/notification journeys | **4 passed, 0 failed**                                                                                                                             |
| Complete desktop/mobile E2E run                 | **60 passed, 2 failed** because the legacy reception test expected the old six-item owner navigation                                               |
| Updated reception navigation/privacy rerun      | **2 passed, 0 failed**; verifies the report item remains absent for reception                                                                      |
| Final coverage                                  | All **62 distinct E2E cases** verified; no unresolved failure                                                                                      |
| Visual review                                   | Overview, cash/visit reports and notifications on desktop/mobile in light, dark, glass and glass-dark; preserved reception reviewed in four themes |

The reception test expectation was updated to include the intentionally added
owner/doctor report section. Registration, appointments, ten-row paging and
secretary privacy checks were retained and passed; no application behavior was
removed to satisfy that check. Full-suite and targeted rerun counts are recorded
separately above rather than describing the first run as clean.

Screenshots are delivered under `/workspace/clinicos-review/reports-notifications`
and in `reports-notifications-review.zip`. They include 24 new-screen captures
(3 screens × 4 themes × 2 devices), two administrative-reception notification
captures and selected preserved-reception screenshots. No auth traces, cookies,
configuration secrets or real patient data are included.

No production deployment or merge. The previous clinical-workspace features,
old textual prescriptions, structured prescriptions/corrections, late results,
private attachment limits, queue/billing behavior and password policy are kept.

## Changed files

- `README.md`
- `apps/api/src/app.ts`
- `apps/api/src/clinic-controller.ts`
- `apps/api/src/clinic-notifications.ts`
- `apps/api/src/clinic-report-csv.ts`
- `apps/api/src/clinic-reporting-core.ts`
- `apps/api/src/clinic-reports.ts`
- `apps/api/src/clinic-service.ts`
- `apps/web/app/clinic/accounts.tsx`
- `apps/web/app/clinic/clinic.css`
- `apps/web/app/clinic/notifications.tsx`
- `apps/web/app/clinic/overview.tsx`
- `apps/web/app/clinic/reports/components.tsx`
- `apps/web/app/clinic/reports/overview.tsx`
- `apps/web/app/clinic/reports/panel.tsx`
- `apps/web/app/clinic/shared.tsx`
- `apps/web/app/clinic/workspace.tsx`
- `docs/API.md`
- `docs/CLINICAL_DOCUMENTS.md`
- `docs/CLINIC_REPORTS_NOTIFICATIONS.md`
- `packages/contracts/src/clinic-reports.ts`
- `packages/contracts/src/clinic.ts`
- `prisma/migrations/202611170001_clinic_reports_notifications/migration.sql`
- `prisma/schema.prisma`
- `tests/clinic-report-components.test.ts`
- `tests/clinic-reports.test.ts`
- `tests/e2e/clinic-report-fixture.ts`
- `tests/e2e/clinic-reports.spec.ts`
- `tests/e2e/reception.spec.ts`

No existing data column or historical documentation file was deleted.

> Native owner-paired ClinicOS/ClinicOS+ → LabOS/PharmaOS handoffs are implemented: [SYSTEM_CONNECTIONS.md](SYSTEM_CONNECTIONS.md). Earlier statements deferring all integration are historical; third-party transport and cross-tenant private files remain deferred.

> Owner-attested historical pharmacy invoice reconciliation is now available: [PHARMACY_RECONCILIATION.md](PHARMACY_RECONCILIATION.md). Earlier descriptions of unallocated invoices remain historical; invoices without evidence still stay unallocated.

> Current attachment capacity is 5 MiB; the scoped transport limits and verification are documented in [ATTACHMENT_CAPACITY.md](ATTACHMENT_CAPACITY.md). Earlier size limits below are historical.

# System completion — implementation ledger

Branch: `feat/clinicos-finalization`, base `67854da`. Authorized on 2026-11-14
(Baghdad). Complete functional gaps in the existing applications; defer linking
independent systems until the last phase. Preserve existing records, permissions,
Cairo/Lucide/RTL and all four appearance combinations. Password policy remains
4–12. No production merge/deployment.

## Delivery sequence

1. ClinicOS: doctor/service/visit-kind/status report filters, follow-up and
   inventory reports/CSV, persistent per-user waiting/receivable alerts.
2. PharmaOS: product editing/archiving, explicit unit conversions, sales returns
   and refunds, inventory movements/count adjustments, expenses, shifts and
   profit based on actual allocated batch cost. Historical invoices remain.
3. LabOS: versioned service/report catalog and snapshots, structured manual
   results with configured units/reference text, appointments and private files.
   Preserve approved reports and keep reception away from clinical contents.
4. ClinicOS+: enforce configured work schedules/capacity and retain room settings;
   reuse existing clinic and departmental services. Do not expand system linking.
5. Full synthetic journeys, permission/tenant/branch isolation, migration,
   typecheck/build and complete browser regression, review images and commits.

## Intentionally later / external prerequisites

Cross-organization referrals, automatic result/prescription delivery and device
integrations remain last at the owner's request. No PACS or automatic medical
interpretation/dosing. Live S3 compatibility, malware-scanning provider,
production backup/restore, independent security/privacy/specialist review and
public-launch authentication work require their own operational setup/review.
Do not describe an unavailable external provider or human review as completed.

## Progress

- [x] ClinicOS reporting/alerts.
- [x] Pharmacy operations.
- [x] Laboratory operations.
- [x] Complex schedules/capacity.
- [x] Final complete verification and delivery.

Each increment records its implemented paths, migration and actual checks below.

## Implemented behavior and data boundaries

### ClinicOS

Report options, summaries, patient/visit rows and CSV share doctor, exact service
name, visit kind and visit-state filters. Cohorts use the first permitted completed
visit before the report end, before the doctor/service filters, so a returning
patient is not renamed “new” after filtering. Selected visit states show explicit
visit counts; new/returning and average waiting concern completed visits only.
Waiting is arrival-to-start where both actual instants exist.

| Indicator / report  | Period and filter meaning                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Receipts            | Actual `ClinicPayment.receivedOn`; method and selected source-visit dimensions/status apply                                    |
| Paid expenses       | Actual `ExpensePayment.paidOn`; method applies, doctor/service dimensions do not invent an allocation of shared branch costs   |
| Net receipts        | Selected receipts minus selected paid expenses; cash flow, not accrued profit                                                  |
| Patient receivables | Current allowed completed-visit balances across all dates/methods, with selected visit dimensions; shown independently         |
| Branch liabilities  | Current shared unpaid expense obligations; independent of doctor/service/payment period                                        |
| Follow-ups          | Requested follow-up day; missing requested day uses creation day, explicitly labeled; source-visit dimensions/privacy apply    |
| Inventory           | Current stock/cost/expiry plus actual permitted visit material consumption in the selected period; method does not alter stock |
| Waiting/debt alerts | Actual overdue arrivals/visit balances, zero disables source; IDs stable, resolution persistent, read/archive per user         |

Settings default to 30 waiting minutes and one calendar debt day. Existing clients
omitting new optional settings do not reset them. Every 30-second scan and explicit
refresh upsert the same sources; re-fetching does not create a result notification.
Psychiatric, branch and role checks apply independently at read/link/CSV/state routes.
A finance-only actor can read ordinary receivable alerts, not clinical events.

### PharmaOS

- Product editing, archive/reactivate and optimistic versions; base inventory unit
  remains fixed. Up to three explicitly configured larger units hold integer
  conversion factors and independent sale prices. Purchases receive quantities in
  the chosen unit with **cost per base unit**; sales allocate base stock FEFO.
- New private invoice lines snapshot unit, factor, actual batch allocations and
  cost. Public invoice lines omit purchase cost. Editing today’s units/prices does
  not rewrite any invoice, return or cost allocation.
- Partial sales/supplier returns preserve the original document. Returned original
  units cannot exceed the original quantity. Sale returns either restore original
  batches or record discard without restocking. Supplier returns cannot remove
  stock already consumed. Actual refund cannot exceed paid cash or leave an
  overpaid net invoice; remaining return value reduces debt separately.
- Stocktakes compare expected vs actual batch quantity under the branch lock;
  mismatches fail atomically. Movement/count/return history is append-only.
- Expenses are obligations; actual partial payments have independent dates/methods.
  Current actor’s same-day cash payments/refunds attach to an open cash shift;
  card/transfer and historical days remain outside the cash box. Closure freezes
  opening/expected/counted/difference; a difference requires an explanation.
- Profit uses period invoice revenue minus period returns, actual allocated cost
  less restocked return cost, expenses by due date and signed stocktake valuation.
  This is a documented operating margin. Receipt/expense-payment/refund dates and
  method filter define **cash flow**, independently of invoice/expense accrual.
  CSV exports the same filtered summary. Debt/old invoice lists are all-time/current.
- Historical invoices without reliable batch allocations remain viewable/printable.
  They are not silently assigned cost or reverse stock into a guessed batch:
  profit is marked incomplete and their automatic stock return is refused. Any
  historic reconciliation needs explicit verified stock/document mapping in a
  later migration/workflow; no patient/user/payment data was deleted.

### LabOS

The same current workspace covers pathology, radiology, dental manufacturing and
optics. Service catalog definitions reuse the existing validated medical-form
engine and renderer (restricted safe field subset). Fields support configured
units and reference descriptions, without generated normal ranges, flags or
clinical interpretations. A visual settings editor publishes a new immutable
version and can archive/reactivate the service. Stable codes/keys identify versions.

New catalog-backed requests store the exact service version/definition snapshot;
manual values validate against it. Required fields are enforced at review/approval.
Old free-text requests remain editable under their old workflow and printable.
Published versions and approved contents cannot be rewritten via the DB or API.
Reception sees administrative information; it receives neither legacy clinical
text nor structured values/snapshots/file metadata, including replayed creation.

Appointments use opt-in Baghdad weekday windows, slot length and capacity, with
branch-lock checks and versioned settings. Existing future bookings prevent an
incompatible schedule change. Cancelled appointments release capacity; arrived
appointments preserve their reservation. Arrival alone does not create a bill;
“register request from booking” links one request/invoice atomically and cannot
bill the same booking twice. The UI appointment ledger shows the last 30 days and
future days; older rows remain in the database/portable export.

Private lab files reuse the existing local-development/S3 storage abstraction and
18,000-byte limit, allowed PDF/PNG/JPEG signature/type/name checks and SHA-256.
Bytes are written/read back before metadata commits; failed uploads are retryable
without a missing-object pointer. Files lock at review and require fresh specialty,
tenant, branch and exact request authorization for download/export. No public URL,
PACS, DICOM processing, machine connection or cryptographic signature is claimed.

### ClinicOS+

Free-text historical hours and rooms remain. Managers optionally configure weekday
windows, slot minutes and capacity; editing requires the destination version and
checks future bookings. A shared schedule component/contract and server helper
serve complex reception and direct clinical booking. New future queues keep their
own day/sequence, booked state and slot; selecting a reception date shows that day.
Arrival is permitted on the booked day; cancellation/no-show respects active visit
state and synchronizes existing clinical links. Unconfigured legacy queues retain
prior behavior. Clinic direct booking additionally retains its existing daily
capacity guard; complex slot capacity is enforced on both paths.

## New migrations (additive, canonical runner)

1. `202611190001_clinic_report_alerts`: optional profile settings and scoped alerts/personal states.
2. `202611190002_alert_integrity`: source identity/scope and state identity guards.
3. `202611200001_pharmacy_operations`: units/versions, private cost allocations,
   returns/movements/counts, cash shifts and expense/payment records. Existing
   receipt methods stay unknown (`NULL`); no inferred historical cash method.
4. `202611210001_lab_operations`: catalog/versions, request snapshots/values,
   work profiles, appointments and private file metadata, approval immutability.
5. `202611220001_complex_schedules`: opt-in schedules/revisions and queue slot time.

All five were applied to local synthetic development/test databases without data
resets. `scripts/verify-migrations.mjs` separately creates a disposable local test
database, applies all **26** migrations, verifies the history/schema and reruns
unchanged; it removes only its own temporary DB. Applied SQL files are immutable.

## Reuse and cleanup

No page, data model or old medical field was removed. Existing specialist trading
and report mutations moved into smaller services with the same route interfaces;
complex destination dialog moved to its own component. The hardened CSV cell
function and request-intent hook became shared modules with backwards-compatible
clinic exports. The existing specialist E2E provisioning helper moved into a shared
fixture; tests retain their original journeys. Historical docs remain, with clear
links to this extension instead of deleting their earlier verification reports.
Owner portable export explicitly includes the new models and authorized file bytes.

## Verification log

- Directed clinic reports/alerts: 29 passed (two files).
- Directed pharmacy + preserved specialist/complex: 28 passed (three files).
- First full Unit/Integration/Component run: **326 passed, 0 failed, 32 files**.
- Fresh migration test: **26 applied**, unchanged rerun passed, temporary DB removed.
- Typecheck passed; API and Next production builds passed with `NODE_ENV=production`.
  An initial build inherited the development runtime mode and failed during Next
  prerender; rerunning in the correct production build mode resolved it.
- Browser verification in progress. Early directed attempts exposed accessible
  selector naming / stale test labels, then refined screenshots and CSV assertions;
  final complete results are recorded below after the last application change.

Production provider/independent human checks remain separate from these synthetic
functional results. This change is not a production readiness certification.

## Regression corrections found during completion

- Extended the overview API's strict query contract as well as the report API, so
  the shared new filters work on both screens. An integration assertion compares
  their exact filter/activity/financial projections.
- Open cash shifts remain in the response even after more than 100 closed shifts;
  only the closed history is bounded. Inventory history states its 500-row UI
  bound; portable export retains the full data.
- Closing a previous visit while its prescription is still loading no longer asks
  to discard nonexistent changes. Current-visit completion still waits for document
  readiness, and genuinely pending history edits still require confirmation. The
  full clinic journey deliberately delays the historical prescription response.
- Zero-price pharmacy items can be returned to stock without inventing a refund;
  selection is based on quantity, not money. Covered in all three device journeys.
- The appointment concurrency test now replays the actual winner's intent key;
  either simultaneous request may legitimately win the last slot.

## Run the reviewed branch in a development Codespace

After preserving any unrelated local changes, use the existing application:

```sh
git switch feat/clinicos-finalization
git pull --ff-only origin feat/clinicos-finalization
npm ci
npm run demo:setup
npm run dev
```

`demo:setup` uses the canonical migration runner and preserves accounts/records.
Do not recreate an existing owner account. Keep the dev terminal running and open
port 3000 from Codespaces Ports. There is no new application or production deploy.

## Demo and later boundaries

The delivered paths run inside the current applications and permission model. They
are suitable for a synthetic functional demonstration after the checks recorded
below. This does not claim that every possible production or equipment feature is
complete. Independent-system delivery, cross-system financial reconciliation,
PACS/devices, cryptographic signatures and dedicated printer/scanner drivers remain
in the deferred integration phase. Existing internal referrals are preserved.

Historical unallocated pharmacy invoices are preserved without invented cost or
stock-return mapping. New-file size remains the existing 18 KB transport/storage
limit; large diagnostic images are outside this release. Live S3-provider behavior,
malware scanning, backup/restore operations and independent security/privacy/medical
review were not available here and are not reported as tested. Password policy is
still 4–12; MFA and recovery remain the previously agreed launch prerequisites.
Chromium desktop and emulated mobile/tablet checks do not constitute physical iOS,
Safari, or dedicated hardware verification.

A non-failing `pg` deprecation warning remains in older/shared transactions that
parallelize queries on the same client. The installed pg 8 runtime passes the
recorded checks; review these query flows before any future pg 9 upgrade.

## Before / after this increment

| Area               | Baseline `67854da`                                                               | Current implementation                                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Clinic reporting   | Cash/activity and date/method filters; operational gaps documented               | Doctor/service/kind/state filters on overview and reports, follow-up/inventory CSV, personal waiting/debt alerts                                                   |
| Pharmacy           | Fixed base unit; purchases/sales/debts without return or cost allocation history | Explicit conversion units, immutable actual-cost allocation, returns/refunds, stocktakes, expenses/payments, reconciled cash shifts and qualified operating margin |
| Laboratory         | Specialty free text, approval workflow and billing                               | Same workflow plus versioned catalog/snapshots, validated structured manual values, capacity appointments, private files and portable export                       |
| Complex            | Historical text hours/rooms and daily arrival queue                              | Optional structured schedules/capacity, future dated bookings and arrival/cancel state synchronized with existing doctor queues                                    |
| Prior-visit dialog | A slow initial prescription read could look like pending changes                 | Loading alone can close; real unsaved changes retain the guard                                                                                                     |

No application or page was replaced with a separate project; no existing clinical,
subscription, payment, user or audit history was deleted.

## Final verification after the last application correction

| Check                                 | Actual final result                                                                                                                                                                                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit/component/integration — full run | **327 passed, 0 failed; 32 files**                                                                                                                                                                                                                             |
| Playwright — full run                 | **77 passed, 0 failed, no skipped cases; 13.7 minutes**                                                                                                                                                                                                        |
| Browser projects                      | 36 desktop + 36 mobile + 5 tablet                                                                                                                                                                                                                              |
| New operation journeys                | Pharmacy unit/free-item return/count/expense/shift; catalog appointment/private-file/manual-result/approval/print; filtered report CSV/alerts; future complex queue/capacity                                                                                   |
| Existing regressions                  | Actual login, clinic modes/splitting, doctor and secretary, offline/two-tab conflicts, specialty widgets/psychiatric restrictions, original prescriptions/late results, owner subscriptions, personal notices, waiting display/export and all four appearances |
| Typecheck                             | Passed after last application change                                                                                                                                                                                                                           |
| API build                             | Passed after last application change                                                                                                                                                                                                                           |
| Next production build                 | Passed after last application change, `NODE_ENV=production`                                                                                                                                                                                                    |
| Prisma generation / migrations        | Generated; five additive migrations applied to synthetic dev/test, 26 fresh migrations and unchanged rerun passed                                                                                                                                              |
| Diff whitespace                       | `git diff --check` passed                                                                                                                                                                                                                                      |

The final complete run used managed local services with explicit API/web readiness
checks; it is the authoritative result. Earlier directed/partial runs found the
overview contract and history-loading issues recorded above. One attempt began
after review servers had stopped and failed on unavailable services; it was
repeated with readiness-managed servers. One unit run had 326 passes plus a test
that assumed which concurrent booking must win; replaying the actual winning key
fixed the test. No failing case was skipped in the final runs.

Evidence: [selected review images](review/system-operations/README.md),
[final verification logs](review/system-operations/verification/README.md) and
[changed source manifest](SYSTEMS_COMPLETION_FILES.md). The downloadable review
archive contains 84 original screenshot captures across all four themes and all
three browser projects. The branch includes 28 selected captures. Existing
historical review images remain.

Review branch: [feat/clinicos-finalization](https://github.com/subserom/clinicos/tree/feat/clinicos-finalization).
All work remains on this branch; no merge, force push or production deployment.

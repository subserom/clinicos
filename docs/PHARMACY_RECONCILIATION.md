# Historical pharmacy invoice reconciliation

Review branch: `feat/clinicos-finalization`, after `7792bbb`. Existing PharmaOS
workspace, no separate application or cross-system delivery. Synthetic data only.

## Operator workflow

**الحسابات والتقارير ← مطابقة الفواتير التاريخية** is visible only to the tenant
owner. Select an unallocated sale/purchase invoice, enter an evidence reference
and reason, and explicitly map **every** original line by position to an existing
product, historical unit label/conversion and original batches/base quantities.
No matching by names, inferred conversions, or automatic batch selection.
Archived products and exhausted/expired original batches remain eligible;
current stock is not evidence of historical sales.

Preview shows original/mapped names, quantities, conversions, batch costs,
original total and matched cost. An edit clears preview and confirmation.
Posting requires explicit owner attestation and an unchanged preview fingerprint.
It atomically adds immutable private allocation rows and a reconciliation record.
It **does not change** original invoice JSON, totals, receipts or current stock.
No receipt backfill or inventory movement. Existing reports and returns consume
these private lines using the same code paths as newly created invoices.

This is **owner-attested provenance**, not proof of paper records. The server
checks identities, scope and exact arithmetic; it cannot prove which batch was
sold historically. If evidence or matching batch/cost is unavailable, leave the
invoice unallocated. Profit remains explicitly unavailable where applicable and
batch-based returns remain blocked. Do not create fictional batches or change
stock to pass reconciliation.

## Validation and preservation

- Strict schema: 1–100 unique positions, 1–100 unique batches per line, complete
  invoice coverage, bounded integers and no unknown envelope properties.
- Original names/positive quantities/nonnegative prices must be valid, with line
  sum exactly matching the original total. No repair/rewrite of malformed JSON.
- Stored original product/unit/factor/base quantity, when present, must agree.
  Original batch labels, when present, must also agree.
- Product and batches must share the exact tenant/branch; batch must belong to
  selected product. Costs come from existing `PharmacyBatch.unitCost`. Purchase
  cost after the explicit conversion must equal original purchase unit price.
- Refuse any existing private allocation (including partial ones) or prior return.
- Hash covers original invoice, evidence/mapping, selected identities, names and
  current batch costs. Recompute under the existing branch transaction lock.
- Identical key/body retries return the original ID, including after lost replies.
  Changed body/key collisions and new attempts on reconciled invoices return 409.
- Unique indexes and one transaction prevent duplicate or partially posted rows.
- Database triggers reject UPDATE/DELETE on records and allocations. There is no
  edit/delete endpoint. A separate reviewed append-only correction workflow is
  needed before offering correction of an incorrectly attested mapping. Review
  the original evidence carefully; no original invoice is ever overwritten.

## Data and API

Additive migration `202611240001_pharmacy_reconciliation` creates only
`PharmacyReconciliation`: scoped invoice FK, actor FK, unique invoice, unique
`(branchId,requestKey)`, immutable trigger. No existing records are changed.
Existing `PharmacyInvoiceLine` holds matched quantity/cost/batch snapshots.
Portable owner export includes the reconciliation record.

All endpoints reuse authentication, tenant access, active membership, branch and
pharmacy department checks, plus **owner** role. Stock/finance permissions alone
are insufficient; platform sessions cannot access tenant reconciliation.
Existing Origin/CSRF and normal JSON body limits remain.

Base: `/api/specialist/PharmaOS/:branch/operations/reconciliations`.

| Method/path     | Input/result                                                                                                      |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| GET base        | Scoped history: ID, invoice ID, actor ID, source reference, reason, preview hash, time. No request hashes.        |
| POST `/preview` | `invoiceId`, `sourceReference`, `reason`, `lines[]` → totals, mapped lines/batch costs, `previewHash`. No writes. |
| POST base       | Same mapping + `previewHash`, `confirmed:true`, UUID `requestKey` → `{id,invoiceId}`.                             |

Line shape: `position`, `productId`, `unitLabel`, positive `factor`,
`allocations:[{batchId,quantity}]`. Allocation quantity is in base units;
original quantity/price come from the saved invoice. Integer Iraqi dinars;
reports retain original invoice day and existing Baghdad-period rules.

Audit event `pharmacy.invoice.reconciled` records tenant/branch/actor/action,
target ID, success outcome and server time. Evidence reference, reason and line
contents are retained in the protected reconciliation record, not the audit log.

## Verification and limits

Final actual counts and review evidence are appended at delivery. Initial focused
run found an invalid test-fixture membership field (corrected to existing
`organizationWide`); no application workaround. Initial browser run used wrong
navigation labels in the new test, corrected to actual **الحسابات والتقارير** and
**البيع**. A sandboxed build could not read its TypeScript subprocess configuration;
the normal local build with approved subprocess permissions passed.

No dependency/password-policy changes, data deletion, merge, deployment or
integration. Live S3, backup/restore, independent security/privacy review and
public-launch authentication work remain external prerequisites.

## Changed implementation files

| Area               | Files                                                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------------- |
| Contract           | `packages/contracts/src/pharmacy-reconciliation.ts`                                                                   |
| API and export     | `apps/api/src/pharmacy-reconciliation.ts`, `apps/api/src/app.ts`, `apps/api/src/workspace-tools.ts`                   |
| Existing workspace | `apps/web/app/systems/components/pharmacy.tsx`, `pharmacy-ops/index.tsx`, `pharmacy-ops/returns.tsx`                  |
| Shared form pieces | `apps/web/app/systems/components/pharmacy-ops/reconciliation.tsx`, `reconciliation-line.tsx`                          |
| Data               | `prisma/schema.prisma`, `prisma/migrations/202611240001_pharmacy_reconciliation/migration.sql`                        |
| Tests              | `tests/pharmacy-reconciliation.test.ts`, `tests/e2e/system-operations.spec.ts`                                        |
| Documentation      | `README.md`, `docs/API.md`, `docs/SECURITY.md`, `docs/SYSTEMS_COMPLETION.md`, this document and review evidence below |

No existing page/component/style/icon/function or historical document was removed.
New UI separates mapping-line fields from evidence/preview/confirmation state;
backend scope and locking reuse existing specialist services. No LabOS or
ClinicOS+ feature logic changed. The existing shared API registration and owner
export list gained the new controller/model only.

## Final check results

All final checks below ran after the final application change; only documentation
and review-file copying followed. Evidence: [review directory](review/pharmacy-reconciliation/).

| Check                                          | Actual result                                                                                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complete unit/component/integration suite      | **335 passed, 0 failed**, 33 files, 87.72s. Includes 6 reconciliation integration cases.                                                           |
| Final targeted Playwright operations suite     | **15 passed, 0 failed**, 3.2m: 5 desktop + 5 mobile + 5 tablet. Existing flows in all four systems plus reconciliation/response-loss retry/return. |
| TypeScript                                     | API, web and tools typecheck passed.                                                                                                               |
| API production build                           | Passed.                                                                                                                                            |
| Next production build                          | Passed, optimized bundle and all 12 prerendered pages.                                                                                             |
| Prisma client generation                       | Passed (6.19.3).                                                                                                                                   |
| Existing local synthetic dev/test DB migration | Additive migration applied successfully; records retained.                                                                                         |
| Fresh migration verification                   | **28 applied**, unchanged second run passed, disposable local DB only.                                                                             |
| Source diff whitespace                         | `git diff --check` passed.                                                                                                                         |

The complete pre-existing E2E inventory was not rerun in this incremental change;
15 affected/operational browser journeys were run. The earlier complete 77-case
run is preserved in `SYSTEMS_COMPLETION.md`, not presented as a fresh result.
An initial 15-case run had 12 passes/3 new-test selector failures; focused selector
repairs then passed, followed by the clean 15-case final run above. Selectors now
use existing navigation labels and accessible combobox names rather than nested
label text containing options. No application behavior was weakened for tests.

Synthetic integration checks include unchanged originals/receipts/stock, preview
without writes, owner-only scope, foreign tenant/branch/product/batch denial,
non-owner/platform denial, invalid/incomplete mappings, original purchase cost,
explicit conversions/split batches, stale preview refusal, concurrent identical
requests, mismatched-key rejection, immutable history and correctly costed returns.
Browser tests additionally drop the response **after server commit**, retry from
the same visible form/key, verify one record and exercise a real partial return.

Reviewed desktop light and mobile dark images; all captured variants assert no
horizontal body overflow. Cairo/Lucide/RTL and existing four theme combinations
are retained. Twelve selected review PNGs are committed, with 24 originals in
`/workspace/clinicos-review/pharmacy-reconciliation-review.zip` in this workspace.

| Review          | Images                                                                                                                                                                                                                                                                                                                                                                             |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Desktop preview | [Light](review/pharmacy-reconciliation/desktop-pharmacy-reconciliation-preview-light.png), [dark](review/pharmacy-reconciliation/desktop-pharmacy-reconciliation-preview-dark.png), [glass](review/pharmacy-reconciliation/desktop-pharmacy-reconciliation-preview-glass.png), [dark glass](review/pharmacy-reconciliation/desktop-pharmacy-reconciliation-preview-glass-dark.png) |
| Mobile preview  | [Light](review/pharmacy-reconciliation/mobile-pharmacy-reconciliation-preview-light.png), [dark](review/pharmacy-reconciliation/mobile-pharmacy-reconciliation-preview-dark.png), [glass](review/pharmacy-reconciliation/mobile-pharmacy-reconciliation-preview-glass.png), [dark glass](review/pharmacy-reconciliation/mobile-pharmacy-reconciliation-preview-glass-dark.png)     |
| Tablet preview  | [Light](review/pharmacy-reconciliation/tablet-pharmacy-reconciliation-preview-light.png), [dark](review/pharmacy-reconciliation/tablet-pharmacy-reconciliation-preview-dark.png)                                                                                                                                                                                                   |
| Posted history  | [Desktop](review/pharmacy-reconciliation/desktop-pharmacy-reconciliation-history-light.png), [mobile](review/pharmacy-reconciliation/mobile-pharmacy-reconciliation-history-light.png)                                                                                                                                                                                             |

Before: legacy invoices without allocation metadata could be viewed/printed but
could not yield a full cost margin or batch-based return. After: an owner with
source evidence can attest a complete mapping, after which existing margin and
return paths work; invoices without evidence retain the previous safe behavior.
Demo flow is verified. This does not certify production readiness. Known pg8
same-client concurrent-query deprecation warnings remain non-failing; production
provider checks and public-launch gates remain documented separately.

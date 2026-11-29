# Practical private attachment capacity

Continues `994e792` on `feat/clinicos-finalization`. Clinic patient/order files and
standalone LabOS request files now accept PDF, PNG and JPEG up to **5 MiB
(5,242,880 decoded bytes)**. Existing scoped authorization, legacy Base64 reads,
object-backed new files, checksum verification and upload retry behavior remain.
Psychiatric files remain deferred; no new cross-system delivery is introduced.

The limit is shared by the browser, contract and storage readers. The existing
JSON/Base64 transport is preserved. Only POSTs to the two attachment upload paths
receive a 7 MiB JSON envelope limit; unrelated clinic requests remain 128 KiB and
other API requests 32 KiB. Origin/CSRF headers are checked before parsing the larger
envelope. File MIME/extension/signature/name checks and scoped controller permission
checks still apply. Linear Base64 validation avoids recursive-regexp stack overflow.
Lab uploads use FileReader rather than building a per-byte JavaScript string array.

Migration `202611230001_attachment_capacity` widens the two storage constraints.
It neither rewrites nor deletes existing bytes, metadata, visit links or audit.
Downgrading to the old application after larger files exist is unsupported: the old
reader limit would reject them. Preserve the new metadata schema/storage readers.

Large clinical images/DICOM/PACS, malware scanning, real S3 IAM/encryption/provider
verification, psychiatric storage authorization and operational backup/restore
still require their previously documented follow-up. No live provider credentials
were available here, and no production or real patient data was used.

Verification includes exact-limit/one-byte-over validation, malformed Base64,
1 MiB clinic upload/download/export with a legacy attachment, larger lab files,
failed storage/retry, approval locks and tenant/branch/role denials. Final results
are recorded below after execution.

Final results: **329 unit/component/integration tests passed** (32 files),
**16 targeted Playwright journeys passed** (6 desktop, 6 mobile, 4 tablet),
Typecheck and API/Next production builds passed. All **27 migrations** passed on
an isolated fresh database with an unchanged rerun. The full 77-browser baseline
belongs to the preceding commit; this increment reran the 16 relevant journeys.
The S3 protocol stub passed; no live S3 provider was tested. Earlier tests assuming
an 18,000-byte storage cap were updated to test the shared new limit.

No password policy change, psychiatric-file activation, cross-system integration,
merge or production deployment. Existing attachments and account data are retained.

Evidence: [unit](review/attachment-capacity/unit.txt), [browser](review/attachment-capacity/browser.txt), [build](review/attachment-capacity/build.txt), [typecheck](review/attachment-capacity/typecheck.txt), [migrations](review/attachment-capacity/migrations.txt).

> Native owner-paired ClinicOS/ClinicOS+ → LabOS/PharmaOS handoffs are implemented: [SYSTEM_CONNECTIONS.md](SYSTEM_CONNECTIONS.md). Earlier statements deferring all integration are historical; third-party transport and cross-tenant private files remain deferred.

> Owner-attested historical pharmacy invoice reconciliation is now available: [PHARMACY_RECONCILIATION.md](PHARMACY_RECONCILIATION.md). Earlier descriptions of unallocated invoices remain historical; invoices without evidence still stay unallocated.

> Current attachment capacity is 5 MiB; the scoped transport limits and verification are documented in [ATTACHMENT_CAPACITY.md](ATTACHMENT_CAPACITY.md). Earlier size limits below are historical.

# Security and deployment gates

Temporary developer access is opt-in and development-only; see [DEVELOPER_LOGIN.md](DEVELOPER_LOGIN.md) for private-port prerequisites, marked synthetic identity/session safeguards and mandatory removal before launch. Ordinary accounts are never promoted by this mechanism. Origin/CSRF validation remains independent and exact.

## Implemented foundation controls

Scrypt salted password hashes (N=16384,r=8,p=1); passwords 4–12 characters. Random opaque sessions stored by digest, 12-hour absolute expiration, revocation on logout. HttpOnly SameSite=Lax cookies; secure cookies mandatory in production. Origin allowlist and custom CSRF header on all mutating routes, including authentication; strict JSON schemas. Bounded pagination. Helmet headers, throttled API, separate rate limits on auth, backend tenant/branch/role checks, append-only audit trigger, generic public authentication errors. No automatic diagnosis or treatment logic.

## Threats and constraints

The API must be private behind the same-origin TLS gateway. Never trust forwarded IP headers from public arbitrary clients. In-memory throttling is per process; deploy one instance or add a Redis store before scaling. Access logs must redact bodies/cookies. Password recovery, email verification, MFA, distributed abuse controls, invitation delivery and security monitoring remain planned. Existing platform-owner session inventory/revoke-other-sessions and password-change revocation are implemented; a general clinical-user device dashboard is not. Invitations are manually copied by an authorized administrator; tokens must not enter analytics, logs or URLs.

## Before real medical data

Independent security review and local legal/privacy review; verified email and MFA; production PostgreSQL least-privilege app account and a separate migration account; encrypted storage and backups; TLS to database; tested restore and retention policies; incident response/on-call; patient correction/export/access workflows; audit retention/access review; scan uploaded documents before any document module release; penetration/tenant-isolation/load/accessibility tests. Never infer Iraqi legal compliance or healthcare certification from software controls.

## Backup/restore runbook (not verified in cloud production)

Use encrypted managed PostgreSQL backups and PITR. Restore to an isolated database, apply migrations, compare tenant row counts and financial reconciliation, verify isolation before switching traffic. Define RPO/RTO and retention with the organization. This initial increment does not certify backup recovery.

## V1 attachment and activity controls

New ordinary attachments use private storage through `AttachmentStorage`; the local adapter is forbidden in production, while the official AWS SDK adapter uses the default credential chain, HTTPS endpoints, signed operations, server-side encryption and no public ACL/presigned URL. PostgreSQL holds metadata, size and SHA-256, not Base64 for new files. Legacy Base64 rows remain readable. Download always rechecks active tenant, branch, clinical permission and patient scope. Psychiatric visit/result attachments remain deferred; private text results retain their additional read/write permissions.

Extension/MIME/signature, decoded size (18,000 bytes), unsafe filename characters and storage key validation are enforced. These checks are **not malware scanning**. Real-provider IAM/encryption/compatibility, malware scanning, coordinated database/object backup-and-restore and retention must be verified before real medical data. A local signed-protocol stub does not certify a live S3 service. Failure consistency and orphan handling are documented in [V1 hardening](CLINICOS_V1_HARDENING.md).

Activity contains organization, nullable branch, actor, action, target, outcome and timestamp only. It excludes filenames, clinical values, prescription/result/note text, passwords and tokens. Prescription/order correction snapshots remain separate protected clinical history. Successful new clinic/form/document/report events and storage failures are instrumented; not every rejected HTTP request has a durable audit event. Existing history remains append-only and unchanged.

Developer login remains explicit opt-in development-only, with synthetic identity/session safeguards and startup revocation; production rejects it even if its flag is set. Passwords remain **4–12** at the owner's request. **MFA and recovery are deferred implementation requirements before public launch**, alongside a reviewed replacement for the current password policy. No implementation or production readiness is claimed for them.

## Demo

Use a separate disposable database with db:seed; require DEMO_SEED=true and a caller-supplied DEMO_PASSWORD. Seed never fabricates implemented clinical/financial behavior. No default production credentials.


## Functional operations extension

- All new specialist routes explicitly deny platform-admin clinical access, then
  check current tenant access, membership, branch and lab specialty. Reception sees
  administrative request/appointment information, not result values, snapshots or
  file lists/downloads. Purchase-cost lines/profit require their existing stock or
  finance permissions. Stock-only users cannot obtain sales return metadata or
  refund a guessed sale ID.
- Lab schemas use a restricted subset of the existing validated medical-form
  definition and values contracts; no executable expressions or generated medical
  interpretations. Published versions, snapshots, approved report contents and file
  metadata are protected in PostgreSQL. A reference description/unit is configured
  by the qualified operator; it is not a diagnostic threshold supplied by the app.
- Lab files reuse the existing private local/S3 ports and 18,000-byte maximum,
  allowed PNG/JPEG/PDF names, MIME/signature checks, SHA-256 integrity and fresh
  authorization for each download/export. There is no public static URL. Storage
  failure does not leave a durable metadata row pointing to an unverified object;
  a possible committed object is never deleted on an ambiguous acknowledgment.
- Returns, stocktake deltas, expense payments and open/close cash shifts serialize
  under branch locks. Repeatable receipt/return/count/payment requests use scoped
  intent keys; stale product/schedule/report versions fail without partial writes.
  Payment dates/methods are explicit; older unknown methods/costs remain unknown.
- Waiting/debt alerts are generated from actual scoped sources, with immutable
  identity, per-user read/archive state and resolution instead of deletion. Hidden
  mental-health visits stay hidden from alerts, reports, CSV and links.
- Audit stores scoped actor/action/target/outcome/time, without result contents,
  filenames, prescription text, passwords or tokens. Portable owner export includes
  new operational records and authorized file bytes, excluding authentication data.

No password policy change (4–12), MFA/recovery implementation, production rollout,
external delivery, device/PACS integration or claim of live S3/scanning validation
is part of this extension. Public-launch prerequisites in the V1 report still apply.

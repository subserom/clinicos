# Security and deployment gates

Temporary developer access is opt-in and development-only; see [DEVELOPER_LOGIN.md](DEVELOPER_LOGIN.md) for private-port prerequisites, marked synthetic identity/session safeguards and mandatory removal before launch. Ordinary accounts are never promoted by this mechanism. Origin/CSRF validation remains independent and exact.

## Implemented foundation controls

Scrypt salted password hashes (N=16384,r=8,p=1); passwords 12–128 characters. Random opaque sessions stored by digest, 12-hour absolute expiration, revocation on logout. HttpOnly SameSite=Lax cookies; secure cookies mandatory in production. Origin allowlist and custom CSRF header on all mutating routes, including authentication; strict JSON schemas. Bounded pagination. Helmet headers, throttled API, separate rate limits on auth, backend tenant/branch/role checks, append-only audit trigger, generic public authentication errors. No automatic diagnosis or treatment logic.

## Threats and constraints

The API must be private behind the same-origin TLS gateway. Never trust forwarded IP headers from public arbitrary clients. In-memory throttling is per process; deploy one instance or add a Redis store before scaling. Access logs must redact bodies/cookies. Password recovery, email verification, MFA, distributed abuse controls, session inventory/revoke-all, invitation delivery and security monitoring remain planned. Invitations are manually copied by an authorized administrator; tokens must not enter analytics, logs or URLs.

## Before real medical data

Independent security review and local legal/privacy review; verified email and MFA; production PostgreSQL least-privilege app account and a separate migration account; encrypted storage and backups; TLS to database; tested restore and retention policies; incident response/on-call; patient correction/export/access workflows; audit retention/access review; scan uploaded documents before any document module release; penetration/tenant-isolation/load/accessibility tests. Never infer Iraqi legal compliance or healthcare certification from software controls.

## Backup/restore runbook (not verified in cloud production)

Use encrypted managed PostgreSQL backups and PITR. Restore to an isolated database, apply migrations, compare tenant row counts and financial reconciliation, verify isolation before switching traffic. Define RPO/RTO and retention with the organization. This initial increment does not certify backup recovery.

## Demo

Use a separate disposable database with db:seed; require DEMO_SEED=true and a caller-supplied DEMO_PASSWORD. Seed never fabricates implemented clinical/financial behavior. No default production credentials.

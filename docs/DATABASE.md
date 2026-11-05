# Data architecture

PostgreSQL is the source of truth. Prisma migrations are version controlled; use the canonical `npm run db:migrate` checksum runner; do not mix with Prisma migrate deploy/db push (see DECISIONS.md). Every tenant-owned table contains organizationId. Composite foreign keys prevent role/branch references across tenants. Identity and platform-only data are global.

```mermaid
erDiagram
  User ||--o{ Session : owns
  User ||--o{ Membership : joins
  Organization ||--o{ Branch : contains
  Organization ||--o{ Role : defines
  Organization ||--o{ Membership : grants
  Role ||--o{ Membership : authorizes
  Membership ||--o{ MembershipBranch : restricts
  Branch ||--o{ MembershipBranch : permits
  Organization ||--o{ Invitation : invites
  Role ||--o{ Invitation : assigns
  Organization ||--o{ AuditLog : records
```

User email is globally unique and normalized. Membership is unique per user/organization; role names and branch names are unique per tenant. Session/invitation tokens are random 256-bit opaque values; only SHA-256 digests are persisted. Expiry is checked on use; logout removes the session. Invitations expire in 7 days, are bound to normalized email, and acceptance consumes them transactionally to prevent replay. Suspended membership cannot use an otherwise valid session.

Audit metadata records IDs/actions only, never passwords, invitation tokens or patient data. Database trigger rejects UPDATE/DELETE on audit records; application writes audit events atomically with changes. Production should additionally isolate migration credentials from application credentials.

## Future entities (not implemented)

Patient → Appointment → QueueEntry → Encounter (signed revisions) → Prescription/items; Service → Invoice/items → Payment/Refund/CashSession; Document private-object metadata; LabOrder/results; ImagingOrder/reports; InventoryItem/StockMovement; Notification; Subscription/Plan; FormTemplate/CustomField. Use composite foreign keys (organizationId, parentId), branch authorization, restrictive deletion and indexes on tenant/date. Financial writes require decimal values and idempotency keys. Scheduling requires PostgreSQL exclusion constraints and transaction tests.

RLS is deferred until a connection-scoped transaction policy and privileged maintenance path are tested; current isolation is application authorization + tenant composite FK defense. No claim of RLS enforcement.

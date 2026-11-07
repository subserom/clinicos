# Delivery update

The supplied guide’s operational clinic scope is implemented on `feat/clinic-workflows`; see [the implementation matrix and limits](CLINIC_WORKFLOWS.md). The phase list below is the original roadmap; advanced structured records, pharmacy/lab, refunds, large files, subscriptions and production readiness remain future work.

# Implementation checklist

## P0: design

- [x] PRD, architecture, domain/ERD, module map, permissions and security plan
- [x] Route map, boundaries, coding/testing conventions

## P1: functional foundation

- [x] Monorepo, migrations, PostgreSQL setup and CI
- [x] Registration/login/logout, live session and tenant membership validation
- [x] Organizations, branches, staff invitations/suspension, custom roles, settings
- [x] Arabic/English responsive workspace and metadata-only platform overview
- [x] Real database access-control tests, browser smoke and build
- [x] Reproducible seed, setup and deployment instructions

P1 acceptance is the functional foundation, not a production security certification. Email delivery, recovery, verification and MFA follow before production release.

## P2: core clinical operations

Patient registration/search/duplicate handling → doctors/schedules → transaction-safe calendar → queue → versioned encounters/signing/amendment → prescription/print → private scanned documents. Each module must have API/UI/persistence/authorization tests before proceeding.

## P3: finance

Service catalog → decimal invoice engine/idempotency → payments/refunds → cashier reconciliation → operational financial reports → manual subscription configuration. No tax assumptions or implied accounting ledger.

## P4: advanced operations

Laboratory → imaging (no PACS claim) → pharmacy → inventory → advanced finance → reporting → consent-aware notifications.

## P5: customization and expansion

Feature activation, specialty forms, custom fields, branding, subscription limits, patient portal and external interfaces.

## P6: production

MFA/recovery/email verification, infrastructure hardening, backups/restore, performance/accessibility/security testing, legal and privacy review. Never deploy real medical data before these gates.

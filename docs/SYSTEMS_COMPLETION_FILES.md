# Changed source/documentation files

Base: `67854da`, branch `feat/clinicos-finalization`. Screenshot and verification artifacts are indexed separately in [review/system-operations](review/system-operations/README.md). No original page/model was deleted. Inline specialist mutations and the destination dialog were moved into the listed shared modules.

91 source, test, migration and documentation paths before review artifacts.

## API

- [apps/api/src/app.ts](../apps/api/src/app.ts)
- [apps/api/src/clinic-alerts.ts](../apps/api/src/clinic-alerts.ts)
- [apps/api/src/clinic-notifications.ts](../apps/api/src/clinic-notifications.ts)
- [apps/api/src/clinic-operational-reports.ts](../apps/api/src/clinic-operational-reports.ts)
- [apps/api/src/clinic-report-csv.ts](../apps/api/src/clinic-report-csv.ts)
- [apps/api/src/clinic-reporting-core.ts](../apps/api/src/clinic-reporting-core.ts)
- [apps/api/src/clinic-reports.ts](../apps/api/src/clinic-reports.ts)
- [apps/api/src/clinic-service.ts](../apps/api/src/clinic-service.ts)
- [apps/api/src/clinic-summary-service.ts](../apps/api/src/clinic-summary-service.ts)
- [apps/api/src/complex-controller.ts](../apps/api/src/complex-controller.ts)
- [apps/api/src/complex-schedules.ts](../apps/api/src/complex-schedules.ts)
- [apps/api/src/complex-sync.ts](../apps/api/src/complex-sync.ts)
- [apps/api/src/lab-attachments.ts](../apps/api/src/lab-attachments.ts)
- [apps/api/src/lab-operations.ts](../apps/api/src/lab-operations.ts)
- [apps/api/src/lab-reporting.ts](../apps/api/src/lab-reporting.ts)
- [apps/api/src/pharmacy-core.ts](../apps/api/src/pharmacy-core.ts)
- [apps/api/src/pharmacy-finance.ts](../apps/api/src/pharmacy-finance.ts)
- [apps/api/src/pharmacy-operations.ts](../apps/api/src/pharmacy-operations.ts)
- [apps/api/src/pharmacy-trading.ts](../apps/api/src/pharmacy-trading.ts)
- [apps/api/src/specialist-controller.ts](../apps/api/src/specialist-controller.ts)
- [apps/api/src/workspace-tools.ts](../apps/api/src/workspace-tools.ts)

## Web

- [apps/web/app/clinic/clinical-documents-panel.tsx](../apps/web/app/clinic/clinical-documents-panel.tsx)
- [apps/web/app/clinic/notifications.tsx](../apps/web/app/clinic/notifications.tsx)
- [apps/web/app/clinic/prescription-editor.tsx](../apps/web/app/clinic/prescription-editor.tsx)
- [apps/web/app/clinic/reports/components.tsx](../apps/web/app/clinic/reports/components.tsx)
- [apps/web/app/clinic/reports/operations.tsx](../apps/web/app/clinic/reports/operations.tsx)
- [apps/web/app/clinic/reports/overview.tsx](../apps/web/app/clinic/reports/overview.tsx)
- [apps/web/app/clinic/reports/panel.tsx](../apps/web/app/clinic/reports/panel.tsx)
- [apps/web/app/clinic/settings.tsx](../apps/web/app/clinic/settings.tsx)
- [apps/web/app/clinic/shared.tsx](../apps/web/app/clinic/shared.tsx)
- [apps/web/app/clinic/use-document-intent.ts](../apps/web/app/clinic/use-document-intent.ts)
- [apps/web/app/clinic/visit-history-dialog.tsx](../apps/web/app/clinic/visit-history-dialog.tsx)
- [apps/web/app/clinic/workspace.tsx](../apps/web/app/clinic/workspace.tsx)
- [apps/web/app/complex/destination-dialog.tsx](../apps/web/app/complex/destination-dialog.tsx)
- [apps/web/app/complex/workspace.tsx](../apps/web/app/complex/workspace.tsx)
- [apps/web/app/components/ui/use-request-intent.ts](../apps/web/app/components/ui/use-request-intent.ts)
- [apps/web/app/components/ui/work-schedule.tsx](../apps/web/app/components/ui/work-schedule.tsx)
- [apps/web/app/design.css](../apps/web/app/design.css)
- [apps/web/app/systems/components/lab-ops/appointments.tsx](../apps/web/app/systems/components/lab-ops/appointments.tsx)
- [apps/web/app/systems/components/lab-ops/catalog.tsx](../apps/web/app/systems/components/lab-ops/catalog.tsx)
- [apps/web/app/systems/components/lab-ops/files.tsx](../apps/web/app/systems/components/lab-ops/files.tsx)
- [apps/web/app/systems/components/lab-ops/request-dialog.tsx](../apps/web/app/systems/components/lab-ops/request-dialog.tsx)
- [apps/web/app/systems/components/lab-ops/settings.tsx](../apps/web/app/systems/components/lab-ops/settings.tsx)
- [apps/web/app/systems/components/lab-ops/use-operations.ts](../apps/web/app/systems/components/lab-ops/use-operations.ts)
- [apps/web/app/systems/components/laboratory.tsx](../apps/web/app/systems/components/laboratory.tsx)
- [apps/web/app/systems/components/pharmacy-ops/context.ts](../apps/web/app/systems/components/pharmacy-ops/context.ts)
- [apps/web/app/systems/components/pharmacy-ops/finance.tsx](../apps/web/app/systems/components/pharmacy-ops/finance.tsx)
- [apps/web/app/systems/components/pharmacy-ops/index.tsx](../apps/web/app/systems/components/pharmacy-ops/index.tsx)
- [apps/web/app/systems/components/pharmacy-ops/product.tsx](../apps/web/app/systems/components/pharmacy-ops/product.tsx)
- [apps/web/app/systems/components/pharmacy-ops/returns.tsx](../apps/web/app/systems/components/pharmacy-ops/returns.tsx)
- [apps/web/app/systems/components/pharmacy-ops/shifts.tsx](../apps/web/app/systems/components/pharmacy-ops/shifts.tsx)
- [apps/web/app/systems/components/pharmacy-ops/stocktake.tsx](../apps/web/app/systems/components/pharmacy-ops/stocktake.tsx)
- [apps/web/app/systems/components/pharmacy.tsx](../apps/web/app/systems/components/pharmacy.tsx)
- [apps/web/app/systems/components/shared.tsx](../apps/web/app/systems/components/shared.tsx)
- [apps/web/app/systems/workspace.css](../apps/web/app/systems/workspace.css)
- [apps/web/app/systems/workspace.tsx](../apps/web/app/systems/workspace.tsx)

## Contracts

- [packages/contracts/src/clinic-reports.ts](../packages/contracts/src/clinic-reports.ts)
- [packages/contracts/src/clinic.ts](../packages/contracts/src/clinic.ts)
- [packages/contracts/src/complex.ts](../packages/contracts/src/complex.ts)
- [packages/contracts/src/csv.ts](../packages/contracts/src/csv.ts)
- [packages/contracts/src/laboratory.ts](../packages/contracts/src/laboratory.ts)
- [packages/contracts/src/pharmacy-operations.ts](../packages/contracts/src/pharmacy-operations.ts)
- [packages/contracts/src/schedules.ts](../packages/contracts/src/schedules.ts)
- [packages/contracts/src/specialist.ts](../packages/contracts/src/specialist.ts)

## Migrations/schema

- [prisma/migrations/202611190001_clinic_report_alerts/migration.sql](../prisma/migrations/202611190001_clinic_report_alerts/migration.sql)
- [prisma/migrations/202611190002_alert_integrity/migration.sql](../prisma/migrations/202611190002_alert_integrity/migration.sql)
- [prisma/migrations/202611200001_pharmacy_operations/migration.sql](../prisma/migrations/202611200001_pharmacy_operations/migration.sql)
- [prisma/migrations/202611210001_lab_operations/migration.sql](../prisma/migrations/202611210001_lab_operations/migration.sql)
- [prisma/migrations/202611220001_complex_schedules/migration.sql](../prisma/migrations/202611220001_complex_schedules/migration.sql)
- [prisma/schema.prisma](../prisma/schema.prisma)

## Tests/tooling

- [tests/clinic-operational-reports.test.ts](../tests/clinic-operational-reports.test.ts)
- [tests/clinic-reports.test.ts](../tests/clinic-reports.test.ts)
- [tests/complex-schedules.test.ts](../tests/complex-schedules.test.ts)
- [tests/e2e/clinic-workflows.spec.ts](../tests/e2e/clinic-workflows.spec.ts)
- [tests/e2e/complex.spec.ts](../tests/e2e/complex.spec.ts)
- [tests/e2e/specialist-fixture.ts](../tests/e2e/specialist-fixture.ts)
- [tests/e2e/specialist.spec.ts](../tests/e2e/specialist.spec.ts)
- [tests/e2e/system-operations.spec.ts](../tests/e2e/system-operations.spec.ts)
- [tests/lab-operations.test.ts](../tests/lab-operations.test.ts)
- [tests/pharmacy-operations.test.ts](../tests/pharmacy-operations.test.ts)

## Docs and configuration

- [README.md](../README.md)
- [docs/API.md](../docs/API.md)
- [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md)
- [docs/CLINICOS_FINALIZATION.md](../docs/CLINICOS_FINALIZATION.md)
- [docs/CLINICOS_PLUS.md](../docs/CLINICOS_PLUS.md)
- [docs/CLINIC_REPORTS_NOTIFICATIONS.md](../docs/CLINIC_REPORTS_NOTIFICATIONS.md)
- [docs/SECURITY.md](../docs/SECURITY.md)
- [docs/SPECIALIST_WORKSPACES.md](../docs/SPECIALIST_WORKSPACES.md)
- [docs/SYSTEMS_COMPLETION.md](../docs/SYSTEMS_COMPLETION.md)
- [playwright.config.ts](../playwright.config.ts)
- [scripts/verify-migrations.mjs](../scripts/verify-migrations.mjs)

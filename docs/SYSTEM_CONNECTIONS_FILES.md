# System connection file manifest

Code and documentation changed for the native handoff increment on `feat/clinicos-finalization`.
No original function, page, data record, stylesheet or historical document was removed.
The existing laboratory creation body was extracted unchanged into a transaction-reusable method.

- [README.md](../README.md)
- [apps/api/src/app.ts](../apps/api/src/app.ts)
- [apps/api/src/branch-locks.ts](../apps/api/src/branch-locks.ts)
- [apps/api/src/clinic-notifications.ts](../apps/api/src/clinic-notifications.ts)
- [apps/api/src/clinical-documents.ts](../apps/api/src/clinical-documents.ts)
- [apps/api/src/lab-reporting.ts](../apps/api/src/lab-reporting.ts)
- [apps/api/src/lab-transfer-report.ts](../apps/api/src/lab-transfer-report.ts)
- [apps/api/src/specialist-controller.ts](../apps/api/src/specialist-controller.ts)
- [apps/api/src/system-connections-core.ts](../apps/api/src/system-connections-core.ts)
- [apps/api/src/system-connections.ts](../apps/api/src/system-connections.ts)
- [apps/api/src/system-transfer-source.ts](../apps/api/src/system-transfer-source.ts)
- [apps/api/src/system-transfer-target.ts](../apps/api/src/system-transfer-target.ts)
- [apps/api/src/system-transfers-core.ts](../apps/api/src/system-transfers-core.ts)
- [apps/api/src/workspace-tools.ts](../apps/api/src/workspace-tools.ts)
- [apps/web/app/clinic/clinical-documents-panel.tsx](../apps/web/app/clinic/clinical-documents-panel.tsx)
- [apps/web/app/clinic/clinical-orders.tsx](../apps/web/app/clinic/clinical-orders.tsx)
- [apps/web/app/clinic/connected-transfers.tsx](../apps/web/app/clinic/connected-transfers.tsx)
- [apps/web/app/clinic/settings.tsx](../apps/web/app/clinic/settings.tsx)
- [apps/web/app/clinic/workspace.tsx](../apps/web/app/clinic/workspace.tsx)
- [apps/web/app/components/connections/settings.tsx](../apps/web/app/components/connections/settings.tsx)
- [apps/web/app/systems/components/incoming-transfer-row.tsx](../apps/web/app/systems/components/incoming-transfer-row.tsx)
- [apps/web/app/systems/components/incoming-transfers.tsx](../apps/web/app/systems/components/incoming-transfers.tsx)
- [apps/web/app/systems/workspace.tsx](../apps/web/app/systems/workspace.tsx)
- [docs/API.md](../docs/API.md)
- [docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md)
- [docs/CLINICAL_DOCUMENTS.md](../docs/CLINICAL_DOCUMENTS.md)
- [docs/SECURITY.md](../docs/SECURITY.md)
- [docs/SPECIALIST_WORKSPACES.md](../docs/SPECIALIST_WORKSPACES.md)
- [docs/SYSTEMS_COMPLETION.md](../docs/SYSTEMS_COMPLETION.md)
- [docs/SYSTEM_CONNECTIONS.md](../docs/SYSTEM_CONNECTIONS.md)
- [docs/SYSTEM_CONNECTIONS_FILES.md](../docs/SYSTEM_CONNECTIONS_FILES.md)
- [packages/contracts/src/clinical-documents.ts](../packages/contracts/src/clinical-documents.ts)
- [packages/contracts/src/system-connections.ts](../packages/contracts/src/system-connections.ts)
- [playwright.config.ts](../playwright.config.ts)
- [prisma/migrations/202611250001_system_connections/migration.sql](../prisma/migrations/202611250001_system_connections/migration.sql)
- [prisma/migrations/202611250002_connection_integrity/migration.sql](../prisma/migrations/202611250002_connection_integrity/migration.sql)
- [prisma/schema.prisma](../prisma/schema.prisma)
- [tests/e2e/system-connections.spec.ts](../tests/e2e/system-connections.spec.ts)
- [tests/system-connections.test.ts](../tests/system-connections.test.ts)

Final review PNGs and non-sensitive test/build/migration logs are under
[review/system-connections/](review/system-connections/).

# Foundation increment validation

Validated on 2026-11-05 in the current Codex cloud machine using Node 24.22.1, PostgreSQL 17, NestJS 12.3.3, Next.js 16.4.5, React 19.3.1 and Prisma 6.19.3. This report covers the implemented foundation; it does not claim the complete healthcare platform is finished.

| Check                       | Result        | Evidence / scope                                                                                                                                                                                                                                                                                            |
| --------------------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Clean locked installation   | Passed        | `npm ci`, followed by generation and startup on the final deduplicated dependency tree                                                                                                                                                                                                                      |
| Prisma generation/schema    | Passed        | `npm run db:generate`, `npx prisma validate`; JS engine, verification preserved                                                                                                                                                                                                                             |
| Database migrations         | Passed        | Both versioned SQL migrations applied to isolated development, test and demo databases; repeat application leaves history current                                                                                                                                                                           |
| Type checking               | Passed        | API, web, shared imported contracts and operational TypeScript scripts                                                                                                                                                                                                                                      |
| Production build            | Passed        | Compiled Nest API + Next Webpack build; Turbopack is not used in saved scripts                                                                                                                                                                                                                              |
| Unit/API integration        | **20 passed** | Password salting, token digests, schema validation, translation parity; real PostgreSQL registration, sessions, tenant/branch isolation, RBAC, invitations/replay/concurrency/expiry, immediate suspension, audit immutability, composite foreign keys, transaction rollback, metadata-only platform access |
| Browser workflows           | **4 passed**  | Desktop and mobile: register → add branch → reload/persist → Arabic/English RTL/LTR → navigation/logout; separate owner/staff sessions: invite → accept → denied administrative write → suspension                                                                                                          |
| Functional readiness        | Passed        | Compiled API and Next server started from documented workspace commands; database health returned `{"status":"ok"}` through same-origin Next proxy                                                                                                                                                          |
| Synthetic demo              | Passed        | Two organizations, synthetic staff and branches in separate `_demo` database; seed rerun preserves existing accounts; random test password was never printed                                                                                                                                                |
| Platform operator tool      | Passed        | Grant and revoke metadata access in demo database; no tenant membership granted                                                                                                                                                                                                                             |
| Production dependency audit | Passed        | `npm audit --omit=dev --audit-level=high`: **0 vulnerabilities reported** at validation time                                                                                                                                                                                                                |

The final API and web processes were left running for development in this machine. Processes are not a publication or a guarantee of persistence in another task. No hosted preview URL was provisioned.

## Diagnosed issues and corrections

- Prisma native engine downloads were denied by network policy. Generation/validation work with the official JS engine configuration; no TLS or checksum bypass. The temporary domain draft addition was removed, restoring the previous custom domain list. No environment publication occurred.
- The experimental Prisma JS migration apply failed on PostgreSQL `name` type deserialization. The canonical checksum-verified SQL runner applies reviewed versioned SQL with one transaction and an advisory lock. Do not mix migration histories; see DECISIONS.md.
- Turbopack worker-port binding failed in this sandbox. The supported Webpack builder is saved and verified.
- Browser tests found unreachable sign-out on short viewports. The sidebar now scrolls, supports dismissal by Escape, and makes the closed mobile navigation inert for keyboard users.
- Dependency audit identified vulnerable transitive packages. Compatible NestJS/Swagger 12 releases supply patched multer; a documented deepmerge-ts override patches the pinned Prisma config dependency. Deduplication and explicit Express adapter selection resolved package-layout injection/loading failures. Clean installation and all final checks passed afterward.
- Initial test selector and email-case expectations were corrected; the final suite tests the actual accessible controls and normalized email identities. No assertions were disabled.

## Unimplemented and unverified scope

Clinical operations (patients, doctors, scheduling, queue, encounters, prescriptions), finance, laboratory, imaging, pharmacy, inventory, documents, notifications, subscriptions, customization and patient portal remain **planned/disabled**. No patient, appointment, document or invoice isolation tests are claimed for modules without implementations.

Password recovery, email verification/delivery, MFA, ownership transfer, staff profile editing, RLS, distributed rate-limit storage, production monitoring, backup restoration, load testing, comprehensive accessibility/security review and local legal/privacy validation remain outstanding. CI workflow is committed but has not run on GitHub. No real medical data, paid infrastructure, production database, deployment, push or publication was used.

The next implementation milestone is patient registration/search with tenant-scoped identifiers, duplicate detection and audited updates, followed by doctor/scheduling workflows. Production authentication hardening remains a release gate.

## Changed file groups

All files in this initial commit are newly added; the repository was empty. Runtime configuration values in `.env`, installed dependencies, build outputs, browser traces and local database contents are ignored and are not committed.

- `apps/api/`: Nest application/controllers, foundation service, session/password/scope policies, database client and runtime bootstrap.
- `apps/web/`: Arabic/English responsive workspace, shared form/panel primitives, styles, root layout and same-origin proxy configuration.
- `packages/contracts/`, `packages/localization/`: strict input schemas, safe response types, permission catalog and bilingual dictionaries.
- `prisma/`: relational schema, two versioned SQL migrations, migration lock and guarded synthetic seed.
- `scripts/`: atomic migration runner, test-database guard and operator-only platform access tool.
- `tests/`: unit/security checks, database integration suite and two browser workflows exercised at two viewport sizes.
- `docs/`: PRD, architecture, database/ERD, module map, permissions, security, roadmap, API contract, decisions, deployment and this validation report.
- Root workspace/tool configuration, `.env.example`, `compose.yaml`, `README.md`, lockfile and `.github/workflows/ci.yml`.

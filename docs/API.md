# Foundation API contract

Base path `/api`. All mutation requests require `Origin` exactly equal to configured `APP_ORIGIN`, `X-Clinicos-CSRF: 1`, JSON content type, and a body no larger than 32 KB. All protected routes use the HttpOnly `clinicos_session` cookie. Session tokens are never returned in JSON. Unknown schema properties are rejected. Errors: 400 invalid input/invitation, 401 absent/expired authentication, 403 permission/scope/origin denial, 404 scoped record missing, 409 conflict/replay, 429 rate limit. Unexpected errors expose no query parameters or sensitive data.

| Method / path                              | Body or query                                                                                                                                            | Required authorization                                                            |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| GET /health                                | none                                                                                                                                                     | Public DB readiness                                                               |
| POST /auth/register                        | Disabled legacy endpoint                                                                                                                                 | Always 403 SELF_REGISTRATION_DISABLED; creates no account or session              |
| POST /auth/signup                          | name, username, password                                                                                                                                 | Public staff account, throttled                                                   |
| POST /auth/login                           | username, password                                                                                                                                       | Public, throttled                                                                 |
| POST /auth/logout                          | `{}`                                                                                                                                                     | Revokes current session if present                                                |
| GET /auth/me                               | none                                                                                                                                                     | Session; safe user fields and authorized workspaces/branches                      |
| POST /organizations                        | name, branchName                                                                                                                                         | Explicit platform flag; creates owner membership                                  |
| GET /organizations/:id/dashboard           | optional branchId                                                                                                                                        | workspace.view + branch scope                                                     |
| GET /organizations/:id/branches            | none                                                                                                                                                     | workspace.view, scoped response                                                   |
| POST /organizations/:id/branches           | name, optional address                                                                                                                                   | branches.manage, organization-wide                                                |
| GET /organizations/:id/roles               | none                                                                                                                                                     | staff.manage, organization-wide                                                   |
| POST /organizations/:id/roles              | name, permissions[]                                                                                                                                      | roles.manage, no privilege escalation                                             |
| GET /organizations/:id/members             | page (1+), fixed size 50                                                                                                                                 | staff.manage, organization-wide                                                   |
| PATCH /organizations/:id/members/:memberId | active                                                                                                                                                   | staff.manage; cannot suspend owner/self or higher-privilege role                  |
| POST /organizations/:id/invitations        | username, roleId, organizationWide, branchIds[]                                                                                                          | staff.manage; target role cannot exceed actor's permissions                       |
| POST /invitations/accept                   | token                                                                                                                                                    | Session with matching username; atomic consumption                                |
| PATCH /organizations/:id/settings          | name, timezone, locale (ar/en), currency (IQD/USD/EUR)                                                                                                   | settings.manage, organization-wide                                                |
| GET /organizations/:id/audit               | page, fixed size 50                                                                                                                                      | audit.view, organization-wide                                                     |
| GET /platform/organizations                | page, fixed size 50                                                                                                                                      | Explicit platform flag; metadata only                                             |
| GET /platform/clients                      | page, fixed size 50                                                                                                                                      | Explicit platform flag; client metadata and initial account name/username only    |
| POST /platform/clients                     | clientType (doctor/medical_complex), organizationName, accountName, username, password, branchName, specialty (required for doctor, omitted for complex) | Explicit platform flag; atomic fresh tenant-owner account; no platform privileges |

Protected system roles cannot be changed through this API. Invite organization-wide scope uses an empty branch list; scoped invites require one or more branch UUIDs belonging to that tenant. An administrator cannot issue owner invitations. Invitation creation returns `{token}` exactly once. Keep it out of URLs, logs, analytics and screenshots.

Workspace-wide branch and role lists are currently bounded by expected foundation size, not subscription limits. Staff/audit/platform lists are server-paginated. Additional operational modules must add server-side filtering before loading clinical datasets.

## Operational clinic API

Prefix: `/api/organizations/:organizationId/clinic/:branchId`. Every route resolves active tenant/branch membership and the explicit permission. Clinical JSON bodies are limited to 128 KB; other endpoints retain 32 KB. All mutations retain the same CSRF and session requirements.

| Resource                                         | Operations                                                          | Permission      |
| ------------------------------------------------ | ------------------------------------------------------------------- | --------------- |
| `profile`                                        | GET/PATCH versioned branch settings                                 | settings.manage |
| `patients`, `patients/:id`                       | GET/POST list/create; GET/PATCH contact detail                      | patients.manage |
| `patients/:id/health`                            | PATCH medical summary                                               | clinical.manage |
| `patients/:id/attachments`, `attachments/:id`    | POST private file; GET authenticated download (or `format=json`)    | clinical.manage |
| `queue`, `queue/:id`                             | GET day list; POST booking/walk-in; PATCH arrived/cancelled/no_show | queue.manage    |
| `follow-ups`                                     | GET pending safe scheduling projection                              | queue.manage    |
| `queue/:id/start`, `call-next`                   | POST start selected/next arrived patient, optional serviceName      | clinical.manage |
| `visits`, `visits/:id`                           | GET search/list/detail; PATCH versioned draft                       | clinical.manage |
| `visits/:id/complete`, `visits/:id/corrections`  | POST idempotent completion / appended correction                    | clinical.manage |
| `visits/:id/payments`, `visits/:id/discount`     | POST keyed partial payment; PATCH discount                          | finance.manage  |
| `materials`, `services`                          | GET clinical consumable/service choices                             | clinical.manage |
| `finance`                                        | GET from/to, page and ledger (revenue/expenses/payroll/inventory)   | finance.manage  |
| `expenses`, `expenses/:id/payments`, `inventory` | POST liability / keyed payment / atomic stock purchase              | finance.manage  |
| `overview`                                       | GET 1/7/30 days, Baghdad calendar aggregates                        | clinical.manage |

`POST /api/auth/change-password` verifies currentPassword/newPassword using the existing 4–12 policy, revokes every account session and clears the current cookie. It rejects temporary passwordless developer identities. Detailed strict request schemas: `packages/contracts/src/clinic.ts`. See [CLINIC_WORKFLOWS.md](CLINIC_WORKFLOWS.md) for retry rules, print behavior and limits.

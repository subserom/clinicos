# Architecture and decisions

## Shape

A TypeScript modular monolith: Next.js 16 / React 19 UI in apps/web, NestJS API in apps/api, PostgreSQL 17 and Prisma 6 migrations in prisma. Prisma 6 is intentionally pinned to version 6.19.3 to use its stable JavaScript query engine; CLI generation uses its opt-in JS schema engine, while a checksum-verified SQL runner applies versioned migrations (see DECISIONS.md). npm workspaces and a committed lockfile make installation reproducible. Node 22.12+ (tested on 24).

The browser calls same-origin /api; Next rewrites to the private Nest API. Cookies stay HttpOnly. The API checks sessions, membership, role permissions, branch scope and request origin before data access. No browser tokens/localStorage credentials. Client contracts (Zod) live in packages/contracts, translations in packages/localization. UI does not decide authorization.

## Boundaries

Auth owns identity and sessions. Organization service owns memberships, roles, branches, invitations, settings and administrative audit. Platform routes return metadata only with a separate platform flag provisioned by an operator CLI. Future clinical, scheduling and finance modules call a shared authorization policy and use composite tenant foreign keys. No microservices, Redis, BullMQ or object storage yet: add them when an actual implemented workflow needs them.

## Routes

Public: / (sign in/register); authenticated: dashboard, branches, team, roles, settings, modules, platform (in-app workspace navigation in first increment). API: /api/auth/{register,login,logout,me}, /api/invitations/accept, /api/organizations, /api/organizations/:id/{dashboard,branches,members,roles,invitations,settings,audit}, /api/platform/organizations. OpenAPI at private API /api/docs. Patient portal, marketing site and password recovery routes are planned, not fake links.

## Extension contracts

Tenant ID comes from a route but is validated against the current user's active membership on every request. A branch scope is either organization-wide or an explicit membership-to-branch relation. New modules must use authorize() and composite tenant relations; write and audit in one transaction. Feature activation cannot enable code marked unimplemented. Future API integrations are versioned separately; no device connectivity is claimed.

## Conventions

Strict TS; bounded validated external input; reject unknown keys; UTC timestamps; IANA timezone settings; decimals for future money. Domain services are separate from controllers and UI. Integration tests use disposable synthetic organizations and a dedicated database. Never log request bodies or secrets. Add module tests before advancing.

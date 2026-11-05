# Deployment pathway (not executed)

Browser customers need no installed software. Prepare Node 24 and managed PostgreSQL 17 with encrypted storage/backups. In this increment, run web and API on the same host/private runtime so the loopback-only API is accessible to Next but never exposed publicly.

1. Provision an isolated database and separate migration/application identities. App user needs CRUD on domain tables, INSERT/SELECT on AuditLog, no ALTER/TRUNCATE or audit UPDATE/DELETE. Review grants and audit-retention administration with the security team.
2. Inject `DATABASE_URL` from secret storage; require server-authenticated database TLS using a trusted CA. Do not print the connection URL. Set `APP_ORIGIN=https://your-confirmed-domain`, `COOKIE_SECURE=true`, `NODE_ENV=production`, `API_INTERNAL_URL=http://127.0.0.1:4000`, `NEXT_TELEMETRY_DISABLED=1`.
3. Install with `npm ci`, generate with `npm run db:generate`, and build with `npm run build`. See DECISIONS.md for the pinned CLI generation configuration.
4. Back up before upgrades. Apply reviewed SQL with the migration identity using `npm run db:migrate`. Restore the least-privilege application identity for runtime. Do not mix this history with Prisma migrate deploy.
5. A process supervisor starts `npm run start -w @clinicos/api` and `npm run start -w @clinicos/web`, with working directory/environment set explicitly. Persist dependencies/files, restart processes after snapshot restoration.
6. Put a TLS reverse proxy in front of the Next web port. Expose only HTTPS; restrict the API/docs and database ports. Preserve the Origin header and cookie properties. Do not add wildcard CORS or untrusted proxy-IP configuration.
7. Check `/api/health` through the gateway, then register/sign in with synthetic data and test branch/tenant denials in a staging environment. Configure body/cookie-redacted logging and incident monitoring.
8. Before multiple API replicas: replace in-process rate limiting with a shared store. Add recovery, verification, MFA and all SECURITY.md gates before admitting real clinical data. Run restore, isolation, accessibility and load tests.

No paid service, domain, real credentials, production database or deployment has been provisioned. Publication of the development environment is a separate user action; source changes in this session were not published.

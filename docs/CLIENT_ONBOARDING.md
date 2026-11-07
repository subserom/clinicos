Current owner entity/account provisioning and subscriptions: [PLATFORM_MANAGEMENT.md](PLATFORM_MANAGEMENT.md). The older API below is retained for compatibility.

# Platform client onboarding

Sign in with an existing platform administrator and open **العملاء / Clients** in the administration menu or from Platform administration, then **إضافة عميل / Add client**.

Choose **طبيب / عيادة / Doctor / practice** or **مجمع طبي / Medical complex**. Enter the organization name, doctor/account holder name, username, password and first branch. Doctors also require a specialty: select a common specialty or **اختصاص آخر / Other specialty** and type a custom value. Passwords follow the existing 4–12 character policy. Usernames are case-insensitive and globally unique. Saving creates an immediately usable account. Share its credentials privately; passwords are never displayed after saving.

The table shows organization, account holder/username, type, specialty, branch count and creation date, in pages of 50. Older organizations remain visible with unspecified type and no linked provisioning account. The linked account is the initially provisioned account; ownership transfer/editing is not part of this feature.

## Updating the existing Codespace

Keep port 3000 private. Stop the previous development server with Ctrl+C, then run from the repository root:

```sh
git switch feat/username-login
git pull --ff-only origin feat/username-login
npm run db:generate
npm run db:migrate
npm run dev
```

Preserve the existing environment configuration selecting the synthetic demo database. Migration `202611060002_platform_clients` adds nullable metadata and an initial-account reference. It does not recreate databases, change existing accounts or backfill client types. No seed or administrator reset is needed. Open the existing private Codespaces port 3000 link and refresh.

## Authorization and persistence

- GET/POST `/api/platform/clients` require an authenticated revocable session and the existing platformAdmin flag on every request.
- Creation atomically creates a fresh user, organization, system roles, tenant-wide Owner membership, first branch and audit events. Both audit events identify the initiating platform administrator. That administrator stays signed in.
- Clients receive ownership of their own organization and **no platform-admin access**. Type and specialty are administrative metadata, not medical permissions or new clinical modules. The existing admin-only doctor design preview is unchanged.
- Username collisions return 409, roll back all writes and never reuse/promote existing accounts. Arbitrary user IDs and privilege fields are rejected. Complexes cannot submit an individual specialty; doctors require a specialty.
- Passwords are salted scrypt hashes. Neither passwords nor session tokens appear in responses, lists or audits. Existing JSON/custom-header CSRF checks, production Origin checking and tenant authorization remain in place. Provisioning does not grant the platform administrator tenant access.

## Verification

Use synthetic databases only. API tests require `TEST_DATABASE_URL` ending in `_test`; browser fixtures require `DATABASE_URL` ending in `_test` or `_demo`, matching the running API. Apply migrations first.

```sh
npm run db:migrate:test
npm run typecheck
npm test
npm run build
# Start dev servers with the synthetic review database, then:
CHROMIUM_PATH=/usr/bin/chromium node --env-file=.env.local node_modules/@playwright/test/cli.js test tests/e2e/platform-clients.spec.ts
```

API coverage: validation, privilege injection, CSRF, anonymous/ordinary-user denial, both client types, password hashing/bounds, login, preserved administrator identity, audit attribution, collision rollback, custom specialties and tenant isolation. Browser coverage: Arabic forms, doctor and complex creation, persisted lists, custom specialties, client login, English/LTR and mobile layout. Browser-created organizations remain in the isolated demo database to preserve their audit trail; temporary test platform administrators and their sessions are removed.

Verified in the Codex synthetic review environment: all 58 API/unit tests, all 12 desktop/mobile browser tests, type checking and both application builds passed. Live Codespaces processes and databases must still be updated using the commands above.

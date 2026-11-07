# Permissions and scope

The API resolves a live session, active organization membership, tenant-specific role, then branch scope. A global platform administrator gains no organization membership automatically.

| Permission      | Owner | Administrator | Receptionist | Auditor |
| --------------- | ----- | ------------- | ------------ | ------- |
| workspace.view  | yes   | yes           | yes          | yes     |
| branches.manage | yes   | yes           | no           | no      |
| staff.manage    | yes   | yes           | no           | no      |
| roles.manage    | yes   | no            | no           | no      |
| settings.manage | yes   | yes           | no           | no      |
| audit.view      | yes   | yes           | no           | yes     |

Owners receive organization-wide scope. Scoped memberships may read only explicitly granted branches and cannot change organization-level settings, roles, team or branches, even if a custom role contains management permissions. Custom role permissions must be a subset of the actor's permissions. Only organization-wide actors can invite; invites cannot grant the protected owner role, and the inviter must have every permission granted by the target role. Owner suspension is forbidden. There is no owner transfer implementation yet. Staff suspension takes effect on the next request.

Future doctor/nurse/cashier/lab policies must be added with module-specific tests before enabling those modules. Missing membership and cross-tenant access return 403; missing/expired sessions return 401. Resource lookups always include the validated organization. UI hides unavailable actions as convenience only.

## Operational clinic permissions

The `/clinic` workspace uses a separate branch-specific server check in `ClinicalService.scope`: `patients.manage` for contact registration/search, `queue.manage` for bookings/arrivals/follow-ups, `clinical.manage` for medical records/visits/private attachments, `finance.manage` for accounts/payroll/inventory, and `settings.manage` for branch configuration. Organization-wide owners or explicitly assigned branch members may use only their authorized branches. Platform access never substitutes for membership. Receptionists receive only patient contacts and queue access; Doctor is a protected system role, and existing custom roles are unchanged. See [CLINIC_WORKFLOWS.md](CLINIC_WORKFLOWS.md) for the role matrix and tested privacy boundaries.

# ClinicOS product requirements

Arabic-first browser SaaS for Iraqi clinics, scalable by configuration from a solo practice to a multibranch medical center. English is supported; IQD and Asia/Baghdad are defaults, not tax assumptions.

## Increment 1 acceptance

An owner registers an organization and first branch atomically, signs in with an expiring revocable session, creates branches and custom roles, generates staff invitations, and switches only authorized workspaces/branches. Invitation acceptance binds an authenticated account with the matching email. A scoped staff member cannot access another branch. Platform administration lists organization metadata only. All state persists in PostgreSQL. All access is enforced on the API, with denial tests against a real database.

Dashboard shows foundation counts calculated from authorized data. Clinical and financial metrics are explicitly unavailable until their modules exist. No fabricated operational data.

## Users and future scope

Owner, organization administrator, branch manager, doctor, nurse, receptionist, cashier, accountant, pharmacist, laboratory/imaging technician, auditor. Platform staff and future patient portal have separate trust boundaries.

See MODULES.md for all planned modules, ROADMAP.md for prioritized work, and SECURITY.md for release gates. This increment is development software, not approved for real patient data.

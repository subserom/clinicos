# Module registry and dependencies

The historical first-increment table below records the original foundation scope. The [clinic workflow increment](CLINIC_WORKFLOWS.md) now implements operational patients, day/number bookings and queue, medical visits/prescriptions, receipts/expenses/payroll, consumable inventory, clinic dashboard and basic private attachments in the existing application. Lab, imaging, retail pharmacy, subscriptions, notifications and the patient portal remain planned.

| #   | Module                     | Dependencies                                                                            | First increment status |
| --- | -------------------------- | --------------------------------------------------------------------------------------- | ---------------------- |
| 01  | Dashboard                  | Identity, tenancy, authorization                                                        | Foundation only        |
| 02  | Patients                   | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 03  | Appointments               | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 04  | Queue                      | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 05  | Electronic medical records | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 06  | Prescriptions              | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 07  | Doctors                    | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 08  | Employees                  | Identity, tenancy, authorization                                                        | Foundation only        |
| 09  | Roles and permissions      | Identity, tenancy, authorization                                                        | Foundation only        |
| 10  | Billing/invoices           | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 11  | Cashier                    | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 12  | Advanced finance           | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 13  | Laboratory                 | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 14  | Imaging                    | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 15  | Pharmacy                   | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 16  | Inventory                  | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 17  | Documents                  | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 18  | Notifications              | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 19  | Reports                    | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 20  | Organizations/branches     | Identity, tenancy, authorization                                                        | Foundation only        |
| 21  | Subscriptions              | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |
| 22  | Customization              | Foundation; clinical modules depend on Patients; financial modules on Services/Invoices | Planned / disabled     |

Every module must define API contract, permissions, tenant/branch ownership, audit events, data lifecycle, feature dependency checks, tests and acceptance criteria. Disabled modules never bypass shared security or block the core workspace. Platform administration exposes only metadata in this increment. Patient portal remains a separate future trust boundary.

## Reference research ledger

Conceptual references requested: Cliniko (scheduling), Carepatron (practitioner UX), Pabau (operations), OpenEMR (encounters), ERPNext (modularity/finance), CharmHealth (structured documentation). No branded assets or source copied. Current feature claims require official documentation verification; none are treated as verified competitive facts in this increment. Official source READMEs checked on 2026-11-05:

- [OpenEMR official repository](https://github.com/openemr/openemr): describes integrated EHR, practice management, scheduling, electronic billing and internationalization. Used only to inform the separation of encounters, scheduling and billing; no source/assets copied.
- [ERPNext official repository](https://github.com/frappe/erpnext): describes invoices, stock and personnel as connected ERP workflows. Supports the core/domain separation decision; no accounting implementation is inferred.

Cliniko, Carepatron, Pabau and CharmHealth live demonstrations/docs have not been verified in this network-restricted session. No current competitive feature claims are made about them. Deeper workflow research remains backlog before their respective clinical/financial increments.

# 0013. Configure the report and share its folder with all internal users, view only

Date: 2026-12-07
Status: Accepted

## Context

Sales ops needs a list of sweep and undo runs with their counts. Standard reporting already does
this, so there is nothing to build: a custom report type, a folder and a summary report.

A report folder cannot be shared with a permission set. The choices for
`Stale_Sweep_Operator` and `Stale_Sweep_Viewer` users were:

1. Share the folder, view only, with all internal users.
2. Create a public group and keep its members in step with the permission set assignments.
3. Share with a role, which this project does not define.

## Decision

Option 1. The folder decides who sees the report definition. The data stays behind `Sweep_Run__c`
object and field permissions, which the two permission sets grant. No second membership list has to
be kept up to date.

## Consequences

- Every internal user can see that the folder and the report exist.
- Checked on `rt-uat` with a Standard User: with `Stale_Sweep_Viewer` the report returns every run;
  without it the Reports API refuses the request (`FORBIDDEN`).
- The profile must allow Run Reports. The permission sets do not grant it.
- If the report definition itself became sensitive, option 2 would be the next step.
- In report metadata for a custom report type, columns are written `Object$Field`, not
  `Object.Field`. The Reports REST API uses the dot form.

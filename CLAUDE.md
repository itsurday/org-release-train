# Project coding rules

An sf CLI release train for the Sales org of a payroll, benefits and HR platform for small businesses.
Personal portfolio project. Read `docs/ARCHITECTURE.md` and `docs/adr/` before changing the design.

## Apex

- Bulk-safe: no SOQL and no DML inside loops. Every method that takes records takes a collection.
- Every class declares a sharing keyword (`with sharing`, `without sharing` or `inherited sharing`),
  with a one-line comment that gives the reason.
- ApexDoc on every public method.
- Tests use the `Assert` class (not `System.assert*`) and create their own data.
- No hard-coded record IDs.

## TypeScript (everything outside Salesforce, Node 20+)

- `strict` mode on.
- Pure logic modules are kept apart from command and IO code. Commands are thin; they read input,
  call a pure function and write output.
- TSDoc on every exported function.
- Tests use recorded `sf --json` outputs as fixtures. Unit tests never call an org.

## Safety rules

- The large org is always called **prod-like** (alias `rt-prod-like`), never "prod" or "production".
- Scratch org aliases: `rt-uat`, `rt-prod-like`. Dev Hub alias: `dev-hub`.
- Synthetic data only. No company names, logos or product names of any employer or target company.
- Never commit auth files, access tokens, usernames or org IDs. Scrub `sf --json` output before
  saving it as a fixture.

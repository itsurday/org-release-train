# 0011. Commit the one synthetic export of the release story

Status: accepted (2026-12-07)

## Context

[ADR 0009](0009-deploy-the-commit-and-gate-on-the-ledger.md) keeps field exports out of git because
they hold record data. The release story on `rt-prod-like` is meant to be readable from the
repository alone, and v1.1.0 deletes `Opportunity.Legacy_Stale_Check__c` only because an export of
that field exists.

## Decision

Commit that one file, `releases/exports/Opportunity.Legacy_Stale_Check__c.csv`. `.gitignore` names it
as the only exception; every other export stays ignored.

It holds 20,000 rows of a record ID and a checkbox value. The records are synthetic and live in a
scratch org that expires. Every value is `false`.

## Consequences

- A reader can check the ledger entry for the export against the file.
- All values are `false`, so the story shows that the gate works, not that data was saved.
- In a real project this file would not be in git. It would go to access-controlled storage with a
  retention period, and the ledger would record where.

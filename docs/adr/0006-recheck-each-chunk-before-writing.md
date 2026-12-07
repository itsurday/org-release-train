# 0006. Re-check each chunk before writing

Date: 2026-12-07
Status: Accepted

## Context

A batch selects its records when the job starts and writes them later, sometimes minutes later.
In between, a sales representative can win the deal, log a new customer contact or delete the
record. Writing from the selected values could turn a won deal into `Closed Lost`, and would store
an out-of-date prior stage for undo.

The build ticket asked for one query and one DML statement per object per execute.

## Decision

In APPLY mode, each execute first queries its opportunities again, with the stale rule, `FOR UPDATE`.
Only rows that still match are written, and their prior stage comes from this query. A row that no
longer matches is counted in `Failed__c`, with the reason in `Errors__c`.

This is a deliberate exception to the ticket: APPLY uses two Opportunity queries per execute (the
re-check, and the read of `LastModifiedDate` after the write). The number is constant per chunk.

## Consequences

- A rep's change made after selection is never overwritten.
- Rows are locked from the re-check to the end of the transaction. A rep saving one of them waits.
- `Failed__c` means "selected but not closed", which includes rows that were skipped on purpose.
- A lock that cannot be taken fails the whole chunk. The job counts it as a job error and the run
  ends as `Failed`; a new run picks the rows up again.
- Dry run does not re-check, because it writes nothing to Opportunity.

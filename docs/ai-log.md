# AI assistance log

Each entry: what was asked, what the AI produced, what was rejected or changed, and why.

This project is built with AI agents. The reviews recorded here were done by the AI lead agent
reviewing its own and its workers' output, unless an entry says that a person did it.

## 1. Closing stale opportunities in a batch (2026-12-07)

**Prompt:** Build `StaleSweepBatch`. In APPLY mode set each selected opportunity to `Closed Lost`,
update with `allOrNone=false`, re-read `LastModifiedDate`, and write one audit chunk. One query and
one DML per object per execute.

**Produced:** The direct reading of the request: build the update from the records the batch
selected, and take the prior stage from the same records.

**Rejected or changed:** Rejected. Selection happens when the job starts and the write happens
later. A deal won in between would be turned into `Closed Lost`, and undo would hold the wrong
prior stage. Each APPLY chunk now queries again with the stale rule, `FOR UPDATE`, and records the
rows it skips. This costs one more query per chunk than the request allowed
([ADR 0006](adr/0006-recheck-each-chunk-before-writing.md)).

## 2. Which access the Apex runs with (2026-12-07)

**Prompt:** Choose the sharing keyword for each class and explain it.

**Produced:** A first draft chose a sharing keyword per class and left the queries and writes
without an access mode, relying on the older habit that Apex database work runs in system mode.

**Rejected or changed:** Changed. Since API 67.0 the default is user mode, and this project is on
68.0. Every query and write now names its mode, the permission sets grant each field the code
touches, and the tests run as a user who has only the permission set
([ADR 0007](adr/0007-sweeper-runs-with-the-operators-access.md)).

## 3. Testing a rejected row (2026-12-07)

**Prompt:** Test that a failed row is recorded without stopping the others.

**Produced:** A test-only static field in the batch that named a record Id to reject.

**Rejected or changed:** Rejected. A test switch inside production code can be reached by mistake
and proves nothing about real database errors. The write now sits behind a small virtual
`OpportunityWriter`; the test overrides it to blank a required field, so the database itself
rejects the row.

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

## 4. Reading `sf apex run` output in a script (2026-12-07)

**Prompt:** Write `sweep.sh`: call the service through `sf apex run`, then poll the run.

**Produced:** A script that piped the Apex to `sf apex run --json` and parsed the whole output as
JSON.

**Rejected or changed:** Changed after the first real run failed. With Apex on stdin, `sf` prints a
prompt line before the JSON. The sweep had started, but the script crashed before it reported the run. It
now parses from the first `{`. A syntax check could not show this; running it did.

## 5. Testing that a later edit survives undo (2026-12-07)

**Prompt:** Test that a record edited after the sweep is counted as a conflict and stays
`Closed Lost`.

**Produced:** The obvious test: sweep, update the record, undo. Written that way, the edit can fall
in the same second as the sweep, and `LastModifiedDate` is only kept to the second.

**Rejected or changed:** Changed before the first run. The test now waits for the next second
before it edits, and edits only the description, so that the time is the single sign of the change.
As a check on the test itself, the time comparison was removed from the batch once: the test failed
(`Expected: Closed Lost, Actual: Prospecting`). The same limit applies in real use and is written
down in [ADR 0008](adr/0008-undo-restores-only-unchanged-records.md).

## 6. Building the release CLI (2026-12-07)

**Prompt:** Build `plan`, `validate`, `promote` and `export` around the sf CLI and sfdx-git-delta,
with a typed error that carries component errors and test failures.

**Produced:** The first design read the errors from the output of the failed `validate` command, in
the same shape as the successful output recorded by the spike. A second assumption was that a delta
folder with only deletions is a valid project.

**Rejected or changed:** Both were wrong, and only an org showed it. A failed `deploy validate`
answers with a job ID and a text message; the details come from `sf project deploy report`. The
failing outputs were recorded as fixtures before the parser was written. A delta that only deletes
has no `force-app` folder, so `sf` refused it: all unit tests passed, and the first real validation
of a field deletion failed.

## 7. Planning a recovery (2026-12-07)

**Prompt:** Build `planRecovery` from the delta between the last good tag and the bad ref: redeploy
changed components, delete added ones, restore deleted ones with a warning.

**Produced:** The request reads as if one delta were enough. It is not: the package manifest of
sfdx-git-delta lists added and changed components together. The tempting shortcuts were to treat
every entry as changed, or to work out additions from file paths.

**Rejected or changed:** Both rejected. Treating all as changed would leave the bad release's new
components in the org; mapping paths to components repeats the delta plugin. The delta is now built
in both directions, and what the reverse delta would delete is what was added
([ADR 0010](adr/0010-recover-from-a-worktree-of-the-tag.md)). A drill on the UAT org then proved the
path: a release with a bad threshold and one extra class passed validation, failed `smoke`, and
`recover` restored the flag and deleted the class.

## 8. Setting up a new org from the documented steps (2026-12-07)

**Prompt:** Write the scripts that create the orgs and load the seed data.

**Produced:** The grant of access to the seed fields sat in `orgs-create.sh`. Both demo orgs came
from that script, so `seed.sh` always worked on them.

**Rejected or changed:** Changed after the final check. On a new org that was deployed with
`sf project deploy start` alone, `seed.sh` crashed on its first query, because the seed fields were
invisible. The grant moved into `seed.sh`, the step that needs it
([ADR 0005](adr/0005-grant-seed-field-access-by-script.md)).

## 9. A weekly job that must not close anything (2026-12-07)

**Prompt:** Add a Monday dry run. A disabled flag must not cause an unhandled exception; log it or
skip, and document the choice.

**Produced:** The shortest way to meet that is to wrap the call in a catch for
`SweepNotAllowedException` and log the message.

**Rejected or changed:** Rejected. The service throws that exception for every refusal, so the catch
would also hide a user who lost the permission set or a threshold of 0: the job would show as
successful each week while no count appeared. The scheduler now asks the service whether the flag is
on and skips only then; a test checks that another refusal still throws. A trial on the UAT org also
showed that a waiting job blocks deployment of the classes it uses
([ADR 0012](adr/0012-unschedule-the-weekly-job-around-releases.md)).

## 10. A report that deployed but would have hidden most runs (2026-12-07)

**Prompt:** Configure a standard report of all sweep and undo runs and ship it through the train.

**Produced:** Hand-written report metadata that the org refused ("Invalid field name"). The report was
then created through the Reports API on the UAT org and retrieved.

**Rejected or changed:** The retrieved file deployed cleanly but was not what was asked. It had the
defaults `scope` = `user` (only the runs of the person looking) and a current-period date filter, so
Sales ops would not have seen runs by other people or from older periods. Both were changed to all
records and all time, and the deployed report was read back through the API to check them.

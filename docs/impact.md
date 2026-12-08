# Impact: how the sweeper is judged

These metrics are written before the first release tag, so the result cannot be chosen after the
fact. `git log` shows the order.

## Metrics

| Metric | Definition | Source |
|---|---|---|
| Open stale count | Open opportunities that match the [stale rule](requirements.md) at the threshold | SOQL count |
| Open stale amount | Sum of `Amount` over the same opportunities | SOQL sum |
| Sweep runtime | Time from start to end of the batch job | `AsyncApexJob` |
| Failed rows | Records the apply run could not update | `Sweep_Run__c` / `Sweep_Chunk__c` |
| Undo conflicts | Records skipped by undo because they changed after the sweep | `Sweep_Run__c` |

## Rollback trigger

Roll back if more than 2% of swept opportunities are reopened by reps within 14 days.

## Before and after

| Label | Timestamp | Threshold | Open stale count | Open stale amount | Total open |
|---|---|---|---|---|---|
| before-v1.0.0 | 2026-12-08T00:54:58.753Z | 90 | 6048 | 184283432 | 13933 |
| after-v1.1.0 | 2026-12-08T01:02:03.312Z | 120 | 3 | 97360 | 9464 |

## Result of the release story (2026-12-07)

| Metric | Value |
|---|---|
| Open stale count at 120 days | 4,472 selected by the apply run, 3 left afterwards |
| Open stale amount at 120 days | 137,221,790 selected, 97,360 left |
| Sweep runtime | Dry run 2 s, apply 65 s, undo 53 s (`Started_At__c` to `Finished_At__c`) |
| Failed rows | 0 |
| Undo conflicts | 3 (4,469 restored) |
| Reopened share | 3 of 4,472 (0.07%), below the 2% trigger |

The two rows in the table above use different thresholds (90 days before v1.0.0, 120 days after
v1.1.0), so do not subtract one from the other. The like-for-like comparison is the 120-day one in
this table. The 3 records left are the ones reopened by hand for the undo demo. The reopened share is
therefore staged, and it shows how the trigger is computed, not what reps did. The undo ran after the
measurement and made the restored records stale again.

## Limits of these numbers

All data is synthetic. The numbers show that the measurement works, not that a business improved.
In a real org the comparison would need a baseline period and the same weeks of an earlier quarter.

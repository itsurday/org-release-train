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

## Limits of these numbers

All data is synthetic. The numbers show that the measurement works, not that a business improved.
In a real org the comparison would need a baseline period and the same weeks of an earlier quarter.

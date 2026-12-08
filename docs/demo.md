# Demo

The release story was run on `rt-prod-like` on 2026-12-07. Everything below can be shown from the
repository and the org as that run left them. `bash scripts/demo.sh` prints the commands that made
the history, in order.

## The history

| Tag or branch | What it changes | Outcome on `rt-prod-like` |
|---|---|---|
| `base` | Seed fields only | Starting state |
| `v1.0.0` | The sweeper, flag in `DRY_RUN` at 90 days | Promoted, smoke passed |
| `v1.1.0` | `APPLY` at 120 days; deletes `Legacy_Stale_Check__c` | Exported, promoted, smoke passed |
| `demo/broken` | A test that cannot pass | Validation failed; never reached the org |
| `v1.1.1` | Threshold typo: 7 days | Validated and promoted; smoke failed; recovered to `v1.1.0` |
| `v1.2.0` | Weekly dry-run sweep (3 Apex classes) | Promoted, smoke passed, job scheduled |
| `v1.3.0` | Report "Sweep runs by result" (configured, no code) | Promoted, smoke passed |

`v1.2.0` is planned from `v1.1.0`, not from `v1.1.1`, because the recovery left `v1.1.0` on the org.
The CLI needed no other base: `main` had already set the threshold back to 120, so the delta holds
only the scheduler change.

The weekly job is now scheduled on `rt-prod-like`. A replay or a recovery that touches the sweep
classes needs `bash scripts/unschedule.sh rt-prod-like` first
([ADR 0012](adr/0012-unschedule-the-weekly-job-around-releases.md)). From 2026-12-14 each Monday adds
a `DRY_RUN` row to the sweep run query below.

## Release metrics

Output of `npm run train -- report`:

| Release | Lead time | Validation | Deploy | Recovered | Time to recover | Recovery run |
|---|---|---|---|---|---|---|
| v1.0.0 | 6m 11s | 1m 41s | 8s | no | - | - |
| v1.1.0 | 35s | 11s | 5s | no | - | - |
| v1.1.1 | 15s | 5s | 4s | yes | 33s | 14s |
| v1.2.0 | 1m 1s | 19s | 4s | no | - | - |
| v1.3.0 | 51s | 6s | 5s | no | - | - |

Change-failure rate: 20% (1 of 5 releases)

These releases were run back to back by one script operator, so lead time and time to recover show
that the measurement works. They are not what a team would see.

## 3-minute plan

Run the `train` commands from `tools/release-train`.

| Time | Show | Say |
|---|---|---|
| 0:00–0:20 | [impact.md](impact.md): metrics and rollback trigger | The measure and the trigger were committed before the first release tag |
| 0:20–0:50 | `npm run train -- plan --from v1.0.0 --to v1.1.0` | Only the delta ships: 2 changes, 1 deletion, and the tests chosen for them |
| 0:50–1:20 | The `v1.1.0` entries in [ledger.json](../releases/ledger.json): `export`, `validate`, `promote` | The deletion needed an export; `promote` quick-deploys the validated job ID |
| 1:20–1:50 | The sweep run query and the chunk query below | Dry run: 6,048 candidates at 90 days, nothing updated. Apply: 4,472 at 120 days, 0 failed |
| 1:50–2:20 | The `FAILED` entries in the ledger (`validate`, `smoke`) and the `recover` entry | A failing test stops at validation. A bad config value passes tests, so `smoke` checks the deployed value |
| 2:20–2:45 | The `UNDO` row of the sweep run query | 4,469 restored; the 3 records edited by hand were left alone |
| 2:45–3:00 | `npm run train -- report`, then [ai-log.md](ai-log.md) | Change-failure rate and time to recover; one AI suggestion that was rejected and why |

Queries for the 1:20 and 2:20 steps:

```bash
sf data query -o rt-prod-like -q "SELECT Kind__c, Mode__c, Status__c, Candidates__c, Updated__c, Failed__c, Restored__c, Conflicts__c FROM Sweep_Run__c ORDER BY CreatedDate"
sf data query -o rt-prod-like -q "SELECT Chunk_Index__c, Updated__c, Failed__c FROM Sweep_Chunk__c WHERE Sweep_Run__r.Name = 'SR-00001' ORDER BY Chunk_Index__c LIMIT 5"
```

## Running it again

Do not promote live in a 3-minute slot: the first validation alone took 1m 41s. The scratch orgs
expire on 2027-01-06, so record the org queries before then.

To replay from the start, delete both orgs, run `scripts/orgs-create.sh` and `scripts/seed.sh`, and
follow `bash scripts/demo.sh`. The tags and `demo/broken` already exist, so no commit is needed. The
replay adds new entries to the ledger, and the counts move with the day the data is seeded.

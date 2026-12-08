# Architecture

The design of the week-1 version and the weekly dry run added in `v1.2.0`. What is planned and not built is marked as such.

## Problem

A Sales org changes often. Each release must be small, validated before promotion, quick to promote,
checked after, and recoverable. Each feature must then be judged by whether it helped. The first
feature through the train is a stale-pipeline sweeper, which closes revenue records and so must be
safe: dry run by default, audited, reversible and gated.

## Components

```text
 developer machine
 +------------------------ tools/release-train (TypeScript) -------------------------+
 | plan     : git tags -> sf sgd source delta -> package.xml + destructiveChanges    |
 |            chooseTestLevel(class->test map) -> RunSpecifiedTests | RunLocalTests  |
 | validate : sf project deploy validate --json                                      |
 | promote  : sf project deploy quick --job-id <validated id>                        |
 | smoke    : sf apex run test (SmokeTests) + SOQL checks                            |
 | recover  : redeploy last-good versions, delete added components                   |
 | impact   : SOQL before/after -> docs/impact.md                                    |
 | ledger   : releases/ledger.json (tag, sha, target, step, times, result, job ids)  |
 +------------------------------------|----------------------------------------------+
                                      | sf CLI (--json), org aliases
                     +----------------+----------------+
                     v                                 v
          rt-uat (~2k opportunities)      rt-prod-like (~20k opportunities)

 Inside each org
   StaleSweepScheduler (Mondays 06:00, DRY_RUN only) --> StaleSweepService
   StaleSweepService --> StaleSweepBatch (200 per chunk, ordered by AccountId)
   Sweep_Run__c  --< Sweep_Chunk__c (prior values as JSON, counts, errors)
   SweepUndoService --> SweepUndoBatch: restore only if unchanged since the sweep, else CONFLICT
   Feature_Flag__mdt (Stale_Sweeper): mode, threshold, record cap
```

| Component | Responsibility |
|---|---|
| Commands (`tools/release-train`) | Read arguments, call `sf` and git, write the ledger. Thin. |
| Decision modules (`chooseTestLevel`, `parseDeployResult`, `parseTestRun`, `flagCheck`, `gates`, `planRecovery`, `report`, `impactTable`) | All decisions. No IO, so they are unit tested with fixtures. |
| `planRelease`, `ledger` | Build the delta and keep the release history, through injected process and file access. |
| `sf/runSf` | The only place that starts `sf`: parses `--json` and turns failures into a typed error. |
| `StaleSweepService` | Selection rule, flag and permission checks, starts jobs. |
| `StaleSweepBatch` | Dry run or apply. Apply re-checks each chunk, then writes ([ADR 0006](adr/0006-recheck-each-chunk-before-writing.md)). |
| `StaleSweepScheduler` | The weekly job. Counts, never closes. Skips when the flag is off. |
| `FlagProvider` | Reads the feature flag. Tests replace it. |
| `SweepUndoService` | Checks the permission and the run, starts one undo per sweep. |
| `SweepUndoBatch` | Conflict-aware restore ([ADR 0008](adr/0008-undo-restores-only-unchanged-records.md)). |
| `Sweep_Run__c`, `Sweep_Chunk__c` | Audit trail and the data needed for undo. |
| Report "Sweep runs by result" | Sales ops reads runs and counts. Standard reporting, configured, no code ([ADR 0013](adr/0013-share-the-report-folder-view-only.md)). |

## Data flow

1. **Release:** commit, tag, `plan` (delta and test level), `validate`, `promote`, `smoke`. Each step
   appends to the ledger.
2. **Sweep:** Sales ops sets the flag and runs a dry run. A holder of `Run_Stale_Sweep_Apply` starts
   apply. Each chunk writes its prior values and errors.
   Each Monday the scheduled job starts a dry run, whatever mode the flag permits.
3. **Recovery:** metadata goes forward to the last good tag; data goes back through sweep undo or a
   re-import of an export. These are two separate paths.

## Integration points

| From | To | How |
|---|---|---|
| CLI | Orgs | `sf` as a child process with `--json`; org aliases only, no credentials in code |
| CLI | git | tags and commit hashes define a release |
| CLI | sfdx-git-delta | `sf sgd source delta` writes manifests into `.release/` (ignored by git) |
| GitHub Actions | Dev Hub and a one-day scratch org | Auth URL from a repository secret; full deploy and Apex tests, then delete ([ADR 0014](adr/0014-ci-with-a-throwaway-scratch-org.md)) |

## Quality attributes

| Attribute | Target | How the design meets it |
|---|---|---|
| Safety | No records closed by accident | Default `DRY_RUN`; apply needs the flag and a custom permission; record cap per run |
| Recoverability (data) | Undo never overwrites later edits | Prior values per chunk; conflict check on `LastModifiedDate` |
| Recoverability (metadata) | Bad release replaced in under 15 minutes | `recover` redeploys the last good tag ([ADR 0010](adr/0010-recover-from-a-worktree-of-the-tag.md)); the ledger records the time |
| Release safety | Nothing unvalidated reaches prod-like | `promote` needs a successful validation job for the same commit and org; only committed files are deployed ([ADR 0009](adr/0009-deploy-the-commit-and-gate-on-the-ledger.md)) |
| Scale | 20k candidates, 0 limit exceptions | Batch size 200; a constant number of queries and one DML per object per chunk; only counters are stateful |
| Lock contention | No `UNABLE_TO_LOCK_ROW` in the demo run | Scope ordered by `AccountId`; row failures captured, not thrown |
| Observability | Every failed row has a visible reason | Errors on the chunk record; counters on the run; ledger per step |
| Storage | Fits a scratch org (about 200 MB) | Capped data volume; audit per chunk, not per record |

## Structure, stack and testing

Decisions with their own records are in [adr/](adr/). The other choices made so far:

| Choice | Reason | Cost |
|---|---|---|
| One repo: `force-app` for metadata, `tools/release-train` for the CLI | One commit and tag describe a whole release | Two toolchains in one repo |
| TypeScript CLI that shells out to `sf` | The commands stay visible and reproducible by hand | Depends on the shape of `--json` output, so fixtures are recorded from real runs |
| Standard SOQL and DML in the org, no extra framework | Small codebase; the logic is easy to read | No reusable selector layer |
| Apex tests in the org, Vitest for the CLI over recorded fixtures | CLI tests are fast and need no org | Fixtures can drift when `sf` changes |

## Key trade-offs

| Decision | Chosen | Instead of | Cost |
|---|---|---|---|
| Pipeline tool | Scripted sf CLI and sfdx-git-delta | DevOps Center or a paid tool | No UI |
| Deploy scope | Delta | Full source each time | A missed dependency fails validation. A `--full` option is planned and not built |
| Recovery | Roll forward | Snapshot restore (does not exist) | Deleted data needs the export |
| Undo | Restore unless changed | Restore all | A person resolves conflicts |
| Audit | One row per chunk with JSON | One row per record | Harder to report on one record |
| Staleness signal | `Last_Customer_Touch__c` | System activity fields | A real org must derive it |

## Known limits of the sweeper

- If a job fails in `start` (for example, a missing field grant), `finish` never runs and the run
  stays `Queued`. `sweep.sh` gives up after about 10 minutes; the reason is under Apex Jobs in Setup.
- While the weekly job is scheduled, the classes it uses cannot be deployed
  ([ADR 0012](adr/0012-unschedule-the-weekly-job-around-releases.md)).
- A run counts at most `Max_Records__c` rows. When `Candidates__c` equals the cap, more may be left.

## Security

- Apply and undo are gated by a custom permission; sharing is declared per class with a reason. The
  matrix and access mode are in [security.md](security.md).
- No tokens, usernames or org IDs in the repo. The CLI uses aliases already authorised on the
  machine.
- The CLI passes arguments to child processes as arrays, not as shell strings, so tag names and
  paths cannot inject commands.

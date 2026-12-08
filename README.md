# Org Release Train

[![CI](https://github.com/itsurday/org-release-train/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/itsurday/org-release-train/actions/workflows/ci.yml)

An sf CLI release train for the Sales Salesforce org of a payroll, benefits and HR platform for small
businesses. It ships an Apex stale-pipeline sweeper in planned releases, then shows validate and quick
deploy, a destructive change, a failed validation, a roll-forward recovery and measured impact.

This is a personal portfolio project, not affiliated with any company. All data is synthetic.

## Problem

A Sales org changes often: new products add fields and automation, and more of the code is written
with AI assistants. Each release must be small, validated before it is promoted, checked after, and
recoverable when something slips through. Each feature must then be judged by whether it helped.

The first feature through the train is pipeline hygiene. Stale open opportunities distort forecasts.
A cleanup that closes revenue records must be safe: dry run by default, gated, audited and reversible.

## Solution

| Who | Does what |
|---|---|
| Release manager | `plan` shows the delta and the test level. `validate` checks it without saving. `promote` quick-deploys the validated job. `smoke` checks the result. `recover` rolls forward to the last good tag. `report` computes release metrics |
| Sales ops | Sets the `Stale_Sweeper` feature flag and runs a dry run: how many deals would close and their amount |
| Sales ops with `Run_Stale_Sweep_Apply` | Applies the sweep. Deals close as `Closed Lost` with a reason, with one audit record per chunk of 200 |
| The same permission | Undoes the sweep. A deal edited after the sweep is counted as a conflict and left alone |
| Engineering lead | Reads [docs/impact.md](docs/impact.md): metrics and rollback trigger defined before the first release, then the results |

The sfdx-git-delta plugin and the sf CLI compute the delta and deploy it. This project adds only the
orchestration around them ([ADR 0001](docs/adr/0001-configure-delta-build-orchestration.md)).

## Skills map

Run `sf` and `git` commands from the repository root and `npm` commands from `tools/release-train`.

| Skill | Where it shows | How to verify |
|---|---|---|
| Apex at volume: bulk, async, limits, locks | `StaleSweepBatch` and `SweepUndoBatch`. Scope ordered by `AccountId` to limit parent-lock contention; rows are re-checked and locked before the write; `allOrNone=false` keeps per-row errors; no SOQL or DML in loops | `sf apex run test -o rt-uat --class-names StaleSweepBatchTest --wait 10` (includes 2,000 records in chunks of 200). Then read the two batch classes |
| Salesforce platform architecture | Custom metadata flag, audit model `Sweep_Run__c` with `Sweep_Chunk__c` details, custom permission, two permission sets, a sharing keyword per class, user-mode data access | Read [docs/security.md](docs/security.md). `sf apex run test -o rt-uat --class-names StaleSweepServiceTest --wait 10` includes users who must be refused |
| sf CLI and change/release management | Delta deploys, test-level selection from [config/test-map.json](config/test-map.json), validate then quick deploy, destructive changes behind an export gate, tagged releases, recovery, a release ledger | `git tag`; `npm run train -- plan --from v1.0.0 --to v1.1.0`; read [releases/ledger.json](releases/ledger.json) |
| Code outside Salesforce | TypeScript CLI: thin commands, decisions in modules with no IO, TSDoc, tests over recorded `sf --json` output | `npm test -- --coverage` (fails below 80% line coverage); `npm run lint` |
| Measuring impact | Metrics and rollback trigger written first; `impact` records SOQL counts; `report` derives lead time, deploy time, change-failure rate and time to recover | `git log --date=iso --format="%h %ad %s" -- docs/impact.md` against `git log -1 --date=iso v1.0.0`; `npm run train -- report` |
| Reliability: safe failure, observability, recovery | Dry-run default; apply needs the flag **and** the permission; errors kept per row; a failed validation blocks promotion; smoke checks the deployed flag values | The `FAILED` and `recover` entries in the ledger; [docs/demo.md](docs/demo.md) |
| AI-assisted development with judgment | A log of what the AI produced and what was rejected or changed, and why; project rules in [CLAUDE.md](CLAUDE.md); a pull request template | Read [docs/ai-log.md](docs/ai-log.md) |
| Turning a vague request into a rule | "Clean up stale pipeline" becomes a selection rule, owners, approval, a success metric and open questions | Read [docs/requirements.md](docs/requirements.md) |

## Prerequisites

- Node.js 20.19 or later (developed on 26.13.1; not run on Node 20)
- Git and a bash shell (Git Bash on Windows)
- Salesforce CLI `sf` (developed with 2.159.7)
- The delta plugin, version 6.45.1: `sf plugins install sfdx-git-delta@6.45.1`. It is not signed by
  Salesforce, so the installer asks for confirmation
- A Dev Hub authorized with the alias `dev-hub`, with room for two scratch orgs

Versions and tool notes: [docs/tooling.md](docs/tooling.md).

## How to run

### Create the orgs and load data

```bash
npm --prefix tools/release-train ci
bash scripts/orgs-create.sh                  # creates or reuses rt-uat and rt-prod-like (30 days)
bash scripts/seed.sh rt-uat uat              #   400 accounts,  2,000 opportunities
bash scripts/seed.sh rt-prod-like prod-like  # 4,000 accounts, 20,000 opportunities
```

`rt-uat` gets all of `force-app`. `rt-prod-like` gets only [manifest/base.xml](manifest/base.xml);
the release train brings the rest. For another org of your own, deploy first, then seed it.

### Run a sweep

```bash
sf org assign permset -n Stale_Sweep_Operator -o rt-uat   # once per org
bash scripts/sweep.sh rt-uat DRY_RUN                      # counts and amount; changes nothing
bash scripts/sweep.sh rt-uat APPLY                        # closes records; needs flag mode APPLY
```

The flag is the custom metadata record `Feature_Flag.Stale_Sweeper` (enabled, mode, stale days,
record cap), so a change to it is a deployment. Who may do what: [docs/security.md](docs/security.md).

### Undo a sweep

```bash
bash scripts/undo.sh rt-uat   # undoes the latest completed APPLY run; prints Restored/Conflicts/Failed
```

A record that someone edited after the sweep is not overwritten; it is counted as a conflict. A
sweep can be undone once ([ADR 0008](docs/adr/0008-undo-restores-only-unchanged-records.md)).

### Scheduled dry run

Every Monday at 06:00 the org can count its stale deals on its own, so Sales ops sees the number
each week. The job never closes a record: it asks for `DRY_RUN` even while the flag says `APPLY`.

```bash
bash scripts/schedule.sh rt-uat     # creates or replaces the job "Stale sweep weekly dry run"
bash scripts/unschedule.sh rt-uat   # removes it
sf data query -o rt-uat -q "SELECT CronJobDetail.Name, NextFireTime, State FROM CronTrigger WHERE CronJobDetail.Name = 'Stale sweep weekly dry run'"
```

- The job runs as the user behind the alias, in that user's time zone. That user needs
  `Stale_Sweep_Operator`.
- Each firing adds a `Sweep_Run__c` with the count and the amount.
- With the flag disabled or missing, the job does nothing and records no run. Any other refusal fails
  the job, which shows under Apex Jobs in Setup.
- **Before a release or a recovery that changes the sweep classes, run `unschedule.sh`, and
  `schedule.sh` after it.** The platform refuses to deploy classes that a waiting job uses
  ([ADR 0012](docs/adr/0012-unschedule-the-weekly-job-around-releases.md)).

### Release a change

Commit first: only committed files are deployed.

```bash
cd tools/release-train
npm run train -- plan --from base --to HEAD                       # delta and test level; no org
npm run train -- validate --target rt-uat --from base --to HEAD   # check-only deploy with tests
npm run train -- promote --target rt-uat                          # quick-deploys that validation
```

`promote` refuses unless the newest validation of the same commit on the same org succeeded. A
release that deletes a custom field also needs an export and `--allow-destructive` on both commands:

```bash
npm run train -- export --target rt-uat --object Opportunity --field <Field__c>
```

Each `validate`, `promote`, `export`, `smoke` and `recover` that runs is added to
`releases/ledger.json`, including failures. A changed Apex class without an entry in the test map
means all local tests. How the gates work, and their limits:
[ADR 0009](docs/adr/0009-deploy-the-commit-and-gate-on-the-ledger.md).

### Check, recover and measure

```bash
npm run train -- smoke --target rt-uat                       # SmokeTests and the flag values
npm run train -- recover --target rt-uat --to v1.1.0         # after a bad release: back to the good tag
npm run train -- impact --target rt-uat --threshold 90 --label uat-check   # adds a row to docs/impact.md
npm run train -- report                                      # release metrics; no org
```

`smoke` exits 1 when an Apex smoke test fails, or the flag record is missing, has an unknown mode, a
threshold outside 30 to 365 days or a record cap above 50,000. `recover` takes the bad commit from the
ledger (or `--from <ref>`), redeploys the tag's versions of what changed, deletes what was added and
runs `smoke`. **It never restores data.** Deleting a field that the bad release added needs an export
and `--allow-destructive`, as in a release. Design and limits:
[ADR 0010](docs/adr/0010-recover-from-a-worktree-of-the-tag.md).

`report --ledger <path>` reads another ledger; a relative path starts at `tools/release-train`.

### Report: sweep runs by result

Sales ops reads the results in a standard Salesforce report. The report is **configured, not built**:
a custom report type, a report folder and a summary report, with no custom code. It ships through the
release train like any other metadata (release `v1.3.0`).

To open it: App Launcher, **Reports**, **All Folders**, **Release Train**, **Sweep runs by result**.

```bash
sf org open -o rt-prod-like -p lightning/o/Report/home
```

- Rows are grouped by Kind (`SWEEP`, `UNDO`) and then by Mode, newest first, with no date filter.
- The folder is shared with all internal users, view only. Running the report needs Run Reports from
  the profile and access to `Sweep_Run__c`, which `Stale_Sweep_Viewer` and `Stale_Sweep_Operator`
  grant ([ADR 0013](docs/adr/0013-share-the-report-folder-view-only.md)).

### Seed data

The generator is seeded (mulberry32): the same size and as-of date give byte-identical CSV files in
`data/`, which git ignores. `seed.sh` uses today's date, so the dates move with the day you load.

```bash
cd tools/release-train
npm run train -- seed-gen --size uat --as-of 2026-12-07 --out ../../data
```

`train` runs the TypeScript sources with tsx, with no build step
([ADR 0004](docs/adr/0004-run-the-cli-with-tsx.md)).

Things to know:

- `seed.sh` loads an org once. It stops if the org already has seeded accounts. To reload, delete
  the org and create it again.
- Each org shows one account more than the seed: the platform creates its own sample account.
- Stale counts grow as days pass after loading, because untouched records get older.

### Measured on 2026-12-07

| Org `rt-prod-like` | Value |
|---|---|
| Opportunities | 20,000 |
| Open, past close date, no touch for 90 days | 6,048 (30.2%) |
| Open, past close date, no touch for 120 days | 4,472 (22.4%) |
| Data storage used after seeding (`sf limits api display`, `DataStorageMB`) | 46 MB of 500 MB |

## How to test

CLI tests need no org:

```bash
cd tools/release-train
npm test -- --coverage   # Vitest; fails below 80% line coverage
npm run lint             # ESLint and type check
```

Apex tests run in an org:

```bash
sf apex run test -o rt-uat --test-level RunLocalTests --code-coverage --result-format human --wait 20
sf apex run test -o rt-uat --class-names SmokeTests --wait 10   # post-deploy checks only
```

## Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) has two jobs.

| Job | Runs on | Does |
|---|---|---|
| `cli` | Pull requests, pushes to `main`, manual runs | On Node 20: `npm ci`, lint, type check, tests with coverage, and the test of the CI log filter |
| `salesforce` | Pushes to `main` and manual runs | Signs in to a Dev Hub, creates a one-day scratch org, deploys `force-app` and runs all local Apex tests |

The `salesforce` job does not run on pull requests because it needs a secret: the sign-in URL of the
Dev Hub (`SFDX_AUTH_URL_DEVHUB`). A pull request can change the code that a job runs, so no pull
request gets the secret. The cost: Salesforce failures show only after a merge.

The scratch org is deleted after every run, also when the deploy or a test fails. CI never deploys to
`rt-uat` or `rt-prod-like`; releases still go through the train by hand.

The log of a public repository is public, so [`scripts/ci-org.sh`](scripts/ci-org.sh) keeps usernames,
org IDs and domains out of it ([ADR 0014](docs/adr/0014-ci-with-a-throwaway-scratch-org.md)).

## Demo

[docs/demo.md](docs/demo.md) holds the release history that was run on `rt-prod-like`, its metrics
and a 3-minute walkthrough. `bash scripts/demo.sh` prints the commands that produced it; it runs
nothing.

## Release flow

```text
 git commit + tag
        |
        v
 [ plan ]      delta from git -> package.xml + destructiveChanges.xml, test level
        |
        v
 [ validate ]  check-only deploy with tests ---- fails ----> stop; the org is unchanged
        |      (deleting a field needs an export and --allow-destructive)
        v
 [ promote ]   quick deploy of the validated job (same commit, same org)
        |
        v
 [ smoke ]     SmokeTests + deployed flag values ---- passes ----> done; measure with impact
        |
      fails
        v
 [ recover ]   redeploy the last good tag, delete what was added, smoke again
               metadata only: data comes back through sweep undo or an export

 validate, promote, smoke and recover each append to releases/ledger.json
```

`recover` is a command that a person runs after reading the failed `smoke`. Nothing runs it
automatically.

## How this maps to DevOps Center

DevOps Center is Salesforce's own pipeline tool, with work items, stages and promotion in a UI. For a
team led by admins it is the better choice. A scripted train fits a team that releases from git and
wants gates it can read, test and run in CI. DevOps Center was not set up in this project, so the
table compares concepts, not measured behaviour.

| Here | Closest idea in DevOps Center |
|---|---|
| Commits and a release tag | Work items and their changes in source control |
| `rt-uat`, then `rt-prod-like` | Pipeline stages, each with an environment |
| `plan` (delta by sfdx-git-delta) | The changes collected in the work items being promoted |
| `validate`, `promote` | Promotion to the next stage, with its test options |
| `smoke`, `recover`, export gate | The team's own checks and procedures |
| `releases/ledger.json`, `report`, `impact` | Deployment history, plus the team's own metrics |

## What a scratch org cannot prove

- **Production deploy rules.** Validate and quick deploy worked against a scratch org
  ([ADR 0002](docs/adr/0002-prod-like-scratch-org.md)). That does not show that production would
  accept the same release; its code coverage rule, for one, is not exercised.
- **Real load.** No real users, no concurrent edits and no production data volume. Ordering by
  Account to avoid `UNABLE_TO_LOCK_ROW` has not been tested under concurrent work; the demo only
  edits records by hand.
- **A long-lived environment.** A scratch org expires after 30 days at most.

Known weak spots of the design itself:

- Staleness comes from a custom field (`Last_Customer_Touch__c`), not from real activity history.
- Recovery cannot restore deleted data without the export. The export gate is a process control, not
  a technical guarantee.
- The test map can drift from the code. A changed class with no entry runs all local tests, but a
  wrong entry runs too few.
- Undo has one level.
- There is no full-source deploy option in the train; a dependency that the delta misses fails
  validation and has to be fixed by hand.

## Architecture and ADRs

- [Architecture](docs/ARCHITECTURE.md): components, data flow, quality attributes, trade-offs
- [Decision records](docs/adr/):
  [delta and orchestration](docs/adr/0001-configure-delta-build-orchestration.md),
  [prod-like org](docs/adr/0002-prod-like-scratch-org.md),
  [roll-forward recovery](docs/adr/0003-recovery-is-roll-forward.md), and later ones on the CLI,
  the sweeper and the release gates
- [Requirements](docs/requirements.md)
- [Impact metrics](docs/impact.md)
- [Security model](docs/security.md)

## AI-assisted development

This project was built with AI agents. [docs/ai-log.md](docs/ai-log.md) records what they produced,
what was rejected or changed, and why. Unless an entry says that a person did a review, an AI agent
did it. Pull requests answer "AI-assisted? What did you verify?"
([template](.github/pull_request_template.md)).

## Not affiliated

This is a personal portfolio project, not affiliated with any company. All data is synthetic.

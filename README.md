# Org Release Train

An sf CLI release train for a Sales Salesforce org of a payroll, benefits and HR platform for small businesses. It ships an Apex stale-pipeline sweeper in planned releases.

This is a personal portfolio project, not affiliated with any company.

Status: the two orgs, the seed data, the sweeper's dry run, apply and undo, and the release commands
`plan`, `validate`, `promote`, `export`, `smoke`, `recover`, `impact` and `report` work. The tagged
release story has been run on `rt-prod-like` ([docs/demo.md](docs/demo.md)). The other sections are
filled in as the features land.

## Problem

To be written.

## Solution

To be written.

## Skills map

To be written.

## How to run

You need Node 20 or later, the Salesforce CLI, Git Bash or another bash shell, and a Dev Hub
authorized with the alias `dev-hub`.

```bash
npm --prefix tools/release-train ci
bash scripts/orgs-create.sh                  # creates or reuses rt-uat and rt-prod-like (30 days)
bash scripts/seed.sh rt-uat uat              #   400 accounts,  2,000 opportunities
bash scripts/seed.sh rt-prod-like prod-like  # 4,000 accounts, 20,000 opportunities
```

`rt-uat` gets all of `force-app`. `rt-prod-like` gets only [manifest/base.xml](manifest/base.xml);
the release train brings the rest.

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

### Release a change

Install the delta plugin once: `sf plugins install sfdx-git-delta@6.45.1`. Commit first: only
committed files are deployed.

```bash
cd tools/release-train
npm run train -- plan --from base --to HEAD                       # delta and test level; no org
npm run train -- validate --target rt-uat --from base --to HEAD   # check-only deploy with tests
npm run train -- promote --target rt-uat                          # quick-deploys that validation
```

`promote` refuses unless the newest validation of the same commit on the same org succeeded. A
release that deletes a custom field also needs an export and `--allow-destructive` on both commands:

```bash
npm run train -- export --target rt-uat --object Opportunity --field Legacy_Stale_Check__c
```

Each `validate`, `promote`, `export`, `smoke` and `recover` that runs is added to `releases/ledger.json`, including
failures. The tests to run come from [config/test-map.json](config/test-map.json); a changed Apex
class without an entry means all local tests. How the gates work, and their limits:
[ADR 0009](docs/adr/0009-deploy-the-commit-and-gate-on-the-ledger.md).

### Check, recover and measure

```bash
npm run train -- smoke --target rt-uat                       # SmokeTests and the flag values
npm run train -- recover --target rt-uat --to v1.1.0         # roll forward to the last good tag
npm run train -- impact --target rt-uat --threshold 90 --label uat-check   # one row in docs/impact.md
npm run train -- report                                      # release metrics; no org
```

`smoke` exits 1 when an Apex smoke test fails, or the flag record is missing, has an unknown mode, a
threshold outside 30 to 365 days or a record cap above 50,000. `recover` takes the bad commit from the
ledger (or `--from <ref>`), redeploys the tag's versions of what changed, deletes what was added and
runs `smoke`. **It never restores data.** Deleting a field that the bad release added needs an export
and `--allow-destructive`, as in a release. Design and limits:
[ADR 0010](docs/adr/0010-recover-from-a-worktree-of-the-tag.md).

`report --ledger <path>` reads another ledger; a relative path starts at `tools/release-train`.

### Seed data

All data is synthetic. The generator is seeded (mulberry32, seed 548): the same size and as-of date
give byte-identical CSV files in `data/`, which git ignores. `seed.sh` uses today's date, so the
dates move with the day you load.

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
| Opportunities | 20,000 (no reduced-size fallback needed) |
| Open, past close date, no touch for 90 days | 6,048 (30.2%) |
| Open, past close date, no touch for 120 days | 4,472 (22.4%) |
| Data storage used (`sf limits api display`, `DataStorageMB`) | 46 MB of 500 MB |

## How to test

```bash
cd tools/release-train
npm test        # Vitest; no org needed
npm run lint    # ESLint and type check
```

Apex tests run in the UAT org:

```bash
sf apex run test -o rt-uat --test-level RunLocalTests --code-coverage --result-format human --wait 20
sf apex run test -o rt-uat --class-names SmokeTests --wait 10   # post-deploy checks only
```

## Demo

To be written.

## Release flow

To be written.

## How this maps to DevOps Center

To be written.

## What a scratch org cannot prove

To be written.

## Architecture and ADRs

- [Architecture](docs/ARCHITECTURE.md)
- [Decision records](docs/adr/)
- [Requirements](docs/requirements.md)
- [Impact metrics](docs/impact.md)
- [Security model](docs/security.md)
- [AI assistance log](docs/ai-log.md)

## Not affiliated

This is a personal portfolio project, not affiliated with any company. All data is synthetic.

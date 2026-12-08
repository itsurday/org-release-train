# Org Release Train

An sf CLI release train for a Sales Salesforce org of a payroll, benefits and HR platform for small businesses. It ships an Apex stale-pipeline sweeper in planned releases.

This is a personal portfolio project, not affiliated with any company.

Status: the two orgs, the seed data and the sweeper's dry run, apply and undo work. The other sections are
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
bash scripts/sweep.sh rt-uat APPLY                        # refused while the flag says DRY_RUN
```

The flag is the custom metadata record `Feature_Flag.Stale_Sweeper` (enabled, mode, stale days,
record cap), so a change to it is a deployment. Who may do what: [docs/security.md](docs/security.md).

### Undo a sweep

```bash
bash scripts/undo.sh rt-uat   # undoes the latest completed APPLY run; prints Restored/Conflicts/Failed
```

A record that someone edited after the sweep is not overwritten; it is counted as a conflict. A
sweep can be undone once ([ADR 0008](docs/adr/0008-undo-restores-only-unchanged-records.md)).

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

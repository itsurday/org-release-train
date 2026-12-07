# 0002. Prod-like scratch org, and what it cannot prove

Status: accepted (2026-12-07)

## Context

The scenario is a team that deploys to a real production org. This project has only scratch orgs,
which live 30 days at most. `sf project deploy validate` and `sf project deploy quick` are
documented as intended for production orgs.

## Decision

Run a spike first (2 hours at most). If validate and quick deploy work against a scratch org, use
them. If not, `validate` uses `sf project deploy start --dry-run --test-level <level>` and `promote`
runs `sf project deploy start` with the same manifest and commit.

The target is always called **prod-like**. Both orgs are rebuilt from scripts.

## Spike result

**PASS** (2026-12-07). The train uses validate + quick deploy.

Environment: sf CLI 2.159.7, API 68.0, a 1-day Developer edition scratch org, one Apex class and one
test class (removed afterwards).

```bash
sf org create scratch -f config/project-scratch-def.json -a rt-spike -v dev-hub -y 1
sf project deploy validate --source-dir force-app --test-level RunLocalTests -o rt-spike --json
sf project deploy quick --job-id <VALIDATE_JOB_ID> -o rt-spike --json
sf org delete scratch -o rt-spike -p
```

| Step | `status` | `checkOnly` | Components | Tests run |
|---|---|---|---|---|
| validate | `Succeeded` | `true` | 2 of 2 | 1 (0 failures) |
| quick | `Succeeded` | `false` | 2 of 2 | 0 (`runTestsEnabled: false`) |

Recorded outputs (IDs, domain and paths replaced by placeholders):
[spike-validate.json](../../tools/release-train/test/fixtures/spike-validate.json),
[spike-quick.json](../../tools/release-train/test/fixtures/spike-quick.json).

What this means for the CLI:

- Quick deploy returns a **new** job ID. The ledger records both.
- The quick deploy result shows no test run. The proof that tests passed is the validation job, so
  `promote` must check the validation result for the same commit.

Not covered by the spike: `RunSpecifiedTests`, destructive manifests, a delta manifest without Apex,
and the expiry of a validated job.

## Consequences: what a scratch org cannot prove

- No production-only rules are exercised, such as the production code coverage requirement on
  deploy. A scratch org accepting quick deploy does not show that production would.
- No real users, concurrent edits or production data volume.
- The org expires, so it is not a long-lived environment in the full sense.

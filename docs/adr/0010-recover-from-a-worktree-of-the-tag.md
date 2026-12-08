# 0010. Recover from a worktree of the tag, and measure from the ledger

Status: accepted (2026-12-07)

## Context

ADR 0003 says that recovery rolls forward to the last good tag. The command must know what is wrong
on the org, tell new components from changed ones, and deploy old files while the working folder is
somewhere else. A package manifest from sfdx-git-delta lists added and changed components together.

## Decision

- **Bad ref:** the commit of the last successful `promote` or `recover` on that org, from the ledger.
  `--from <ref>` replaces it when the ledger does not know.
- **Plan:** the delta is built in both directions. What the reverse delta would delete is what the
  bad release added. `planRecovery` then redeploys changed and deleted components and deletes added
  ones. A restored component prints "metadata restored, data NOT restored".
- **Source:** `git worktree add` checks the tag out into `.release/recover-<tag>`. The two manifests
  are written there, validated with the tests of what is redeployed, and quick-deployed. The worktree
  is removed whether this works or not.
- **Same gates:** deleting a field or object that the bad release added deletes data entered since,
  so it needs `--allow-destructive` and an export, as in ADR 0009.
- **Success:** the step succeeds only when the smoke checks pass after the deployment.
- **Metrics:** `report` counts each org on its own. A release failed when a recovery names its commit.
  "Time to recover" runs from the end of the bad promotion to the end of the recovery.

## Consequences

- A change made in the org by hand, or deployed without the train, is not in the ledger and is not
  undone.
- A restored field gets only the access that redeployed permission sets give. Access granted by
  script or by hand (ADR 0005) must be granted again.
- A drill on the UAT org covered a changed and an added component. The restore of a deleted component
  is covered by unit tests only.
- Recovery does not require that the smoke checks failed. A person decides that a release is bad.
- A bad release that nobody recovered, or that was fixed by a new release, does not count as a
  failure, so the change-failure rate can be too low.
- A recovery is not a new release: it adds no `promote` entry.

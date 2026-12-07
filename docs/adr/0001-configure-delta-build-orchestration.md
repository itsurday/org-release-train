# 0001. Configure the delta and the deploy, build only the orchestration

Status: accepted (2026-12-07)

## Context

sfdx-git-delta already computes the delta between two commits, as `package.xml` and
`destructiveChanges.xml`. The sf CLI already validates and quick deploys. DevOps Center already
gives a pipeline UI with stages and work items.

## Decision

Use sfdx-git-delta and the sf CLI as they are. The TypeScript CLI only orders the steps, picks the
test level, enforces gates, plans recovery and writes the release ledger.

## Consequences

- The codebase stays small and testable.
- There is no UI. The README maps each step to DevOps Center, which is the better choice for an
  admin-led team.
- The train depends on a community plugin that Salesforce does not sign. Its version is recorded in
  [tooling.md](../tooling.md).

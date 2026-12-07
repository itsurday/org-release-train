# 0003. Recovery is roll-forward; data recovery is separate

Status: accepted (2026-12-07)

## Context

Salesforce has no metadata snapshot to restore. Redeploying metadata never brings back data that a
destructive change deleted: a redeployed field is empty. A sweep undo can also collide with edits
made after the sweep.

## Decision

- `train recover` deploys the last good tag's versions of the changed components and deletes the
  components that the bad release added.
- A destructive change to a custom field needs `--allow-destructive` and a recorded data export
  (`sf data export bulk`) first.
- Sweep undo is conflict-aware: it skips records changed after the sweep and reports them.

## Consequences

- No false promise of "rollback".
- A person resolves undo conflicts.
- Without the export, deleted field data is lost. The export gate is a process control, not a
  technical guarantee.

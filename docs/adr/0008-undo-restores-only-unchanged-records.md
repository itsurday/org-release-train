# 0008. Undo restores only unchanged records, once

Date: 2026-12-07
Status: Accepted

## Context

An apply sweep closes revenue records. People keep working after it, so putting every record back
could overwrite their later edits. [ADR 0003](0003-recovery-is-roll-forward.md) separates data
recovery from metadata recovery; this record says how the data side works.

## Decision

- A record is restored only if it is still `Closed Lost` and its `LastModifiedDate` equals the
  value the sweep recorded. Anything else, including a deleted record, is a conflict that is listed
  and left alone. Rows are locked from the comparison to the write.
- Only the latest completed `APPLY` sweep can be undone, and only once. The service locks that run
  before it looks for an earlier undo, so two requests cannot both pass.
- Undo needs `Run_Stale_Sweep_Apply` but not the feature flag. Switching the sweeper off is a likely
  first reaction to a bad sweep and must not remove the way back.

## Consequences

- A later edit of any field blocks the restore, even one unrelated to the stage. This errs toward a
  person deciding.
- `LastModifiedDate` is kept to the second. An edit saved in the same second as the sweep, one that
  leaves the stage at `Closed Lost`, is not detected.
- Undo restores the stage and clears the close reason. The platform then sets probability and
  forecast category from the stage, so a probability that a rep had overridden is not restored.
- A newer completed `APPLY` run hides the older ones, even if it closed nothing.
- A sweep that ended as `Failed` cannot be undone, although its successful chunks stay closed.
- An undo that ends as `Failed` (a chunk threw, for example on a row lock) cannot be started again.
  Its remaining records are restored by hand from the sweep's chunks.

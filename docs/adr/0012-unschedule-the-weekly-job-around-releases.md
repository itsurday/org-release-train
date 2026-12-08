# 0012. Remove the scheduled job around releases that change its classes

Date: 2026-12-07
Status: Accepted

## Context

The weekly dry run is a scheduled Apex job. While it waits, the platform refuses to deploy or delete
`StaleSweepScheduler` and the classes it depends on. This was tried on `rt-uat`: with the job
scheduled, a changed `StaleSweepScheduler` and a changed `StaleSweepBatch` both failed with "This
schedulable class has jobs pending or in progress". It affects `promote` and `recover`.

The choices were:

1. Turn on the Deployment Settings option that allows deployments while Apex jobs are pending.
2. Remove the job before such a release and schedule it again after.

## Decision

Option 2: `scripts/unschedule.sh`, release, `scripts/schedule.sh`.

The org setting also covers jobs that are running, so code could change under an APPLY sweep between
two chunks. It is also a setting for the whole org, made by hand in Setup, outside the release train.

## Consequences

- A release or recovery that touches these classes has two extra steps. `promote` and `recover` do
  not run them: a release that forgets fails at the org with the message above, and the org is
  unchanged.
- If a Monday 06:00 falls between the two steps, that week has no dry run.
- A release that changes only other things, such as the flag record, is expected to need neither
  step. That was not tried.

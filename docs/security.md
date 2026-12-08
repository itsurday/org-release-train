# Security model of the sweeper

Closing opportunities changes forecast data. Access is granted by permission set, and APPLY needs
two independent approvals: a released flag change and a custom permission.

## Who can do what

| Action | `Stale_Sweep_Operator` | `Stale_Sweep_Viewer` | Neither |
|---|---|---|---|
| Start a dry run | Yes | No | No |
| Start an apply run (flag `Mode__c` = `APPLY`) | Yes | No | No |
| Start an apply run (flag `Mode__c` = `DRY_RUN`) | No | No | No |
| Undo the latest completed apply run (the flag does not matter) | Yes | No | No |
| Read `Sweep_Run__c` and `Sweep_Chunk__c` | Yes | Yes | No |
| Create and edit sweep records | Yes (edit: own runs) | No | No |
| Delete sweep records | No | No | No |
| Change the flag | No (needs a deployment) | No | No |

The permission sets add to the user's profile. An operator also needs read and edit on
Opportunity and read on Account from the profile (the Standard User profile has them).

`Sweep_Run__c` is Public Read Only org-wide: viewers see every run, and only the owner of a run
(and administrators) can edit it. `Sweep_Chunk__c` follows its run through master-detail.

## Report access

The folder `Release_Train` is shared view-only with all internal users, because a folder cannot be
shared with a permission set. The rows of "Sweep runs by result" still need access to
`Sweep_Run__c`. See [ADR 0013](adr/0013-share-the-report-folder-view-only.md).

## Sharing choice per class

| Class | Keyword | Reason |
|---|---|---|
| `StaleSweepService` | `with sharing` | The entry point acts only within the caller's record access. |
| `StaleSweepScheduler` | `with sharing` | The count covers what the user who scheduled the job can see. |
| `StaleSweepBatch` | `with sharing` | A sweep never touches a record that its operator cannot see. |
| `SweepUndoService` | `with sharing` | Only a user who can see a run can ask to undo it. |
| `SweepUndoBatch` | `with sharing` | Undo never touches a record that its operator cannot see. |
| `FlagProvider` | `inherited sharing` | Reads only custom metadata, which has no record sharing. |
| `SweepNotAllowedException` | `inherited sharing` | No data access. |
| `TestDataFactory` | `inherited sharing` | Test setup only; each test chooses the running user. |
| `StaleSweepSchedulerTest`, `StaleSweepServiceTest`, `StaleSweepBatchTest`, `SweepUndoServiceTest`, `SweepUndoBatchTest`, `SmokeTests` | `with sharing` | Tests run the code under test as specific users. |

## Access mode

Since API 67.0, Apex database operations run in user mode by default. The sweeper still names the
mode on every query and write, so a reader does not have to know the API version.

Production reads and writes use **user mode**: object permissions, field-level security and
sharing of the operator apply. There is one exception: `finish` reads the error count of its own
`AsyncApexJob` in system mode, because that is a platform job record, not business data. See [ADR 0007](adr/0007-sweeper-runs-with-the-operators-access.md).

## Limits of this model

- **A partial view gives a partial sweep.** An operator who sees only some opportunities gets
  counts for those only. Give the sales operations role access to the whole pipeline. A record that
  the operator can see but not edit is reported as a failed row.
- **Operators can edit their own audit records**, because the batch writes them as the operator.
  A stricter design writes the audit in system mode and gives operators read-only access.
- **Administrators can bypass the service.** Anyone with Author Apex can run the batch class
  directly. That permission already allows changing any opportunity.
- **Undo uses the access of the person who runs it.** A swept record that this person cannot see
  is counted as a conflict. A record that this person can see but not edit is a failed row.
- **The weekly job runs as the user who scheduled it** and cannot apply. If that user loses
  `Stale_Sweep_Operator`, the job fails until someone with the set schedules it again.
- **Undo trusts the audit records.** The owner of a run can edit its `Records_JSON__c`. Undo still
  changes only records that are `Closed Lost` and have the recorded modification time.

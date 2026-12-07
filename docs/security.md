# Security model of the sweeper

Closing opportunities changes forecast data. Access is granted by permission set, and APPLY needs
two independent approvals: a released flag change and a custom permission.

## Who can do what

| Action | `Stale_Sweep_Operator` | `Stale_Sweep_Viewer` | Neither |
|---|---|---|---|
| Start a dry run | Yes | No | No |
| Start an apply run (flag `Mode__c` = `APPLY`) | Yes | No | No |
| Start an apply run (flag `Mode__c` = `DRY_RUN`) | No | No | No |
| Read `Sweep_Run__c` and `Sweep_Chunk__c` | Yes | Yes | No |
| Create and edit sweep records | Yes (edit: own runs) | No | No |
| Delete sweep records | No | No | No |
| Change the flag | No (needs a deployment) | No | No |

The permission sets add to the user's profile. An operator also needs read and edit on
Opportunity and read on Account from the profile (the Standard User profile has them).

`Sweep_Run__c` is Public Read Only org-wide: viewers see every run, and only the owner of a run
(and administrators) can edit it. `Sweep_Chunk__c` follows its run through master-detail.

## Sharing choice per class

| Class | Keyword | Reason |
|---|---|---|
| `StaleSweepService` | `with sharing` | The entry point acts only within the caller's record access. |
| `StaleSweepBatch` | `with sharing` | A sweep never touches a record that its operator cannot see. |
| `FlagProvider` | `inherited sharing` | Reads only custom metadata, which has no record sharing. |
| `SweepNotAllowedException` | `inherited sharing` | No data access. |
| `TestDataFactory` | `inherited sharing` | Test setup only; each test chooses the running user. |
| `StaleSweepServiceTest`, `StaleSweepBatchTest` | `with sharing` | Tests run the code under test as specific users. |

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

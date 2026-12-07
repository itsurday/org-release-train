# Requirements: stale pipeline cleanup

The request starts as one vague sentence: "clean up the stale pipeline". This page turns it into a
rule that can be tested, with an owner, an approver and a way to judge the result.

## Stale rule (version 1)

An opportunity is stale when all of these are true:

1. It is open (`IsClosed = false`).
2. `CloseDate` is before today.
3. `Last_Customer_Touch__c` is older than N days (`Last_Customer_Touch__c < TODAY - N`).

N comes from the `Stale_Sweeper` feature flag. The default is 90.

| Case | Stale? |
|---|---|
| Open, close date passed, last touch 91 days ago, N = 90 | Yes |
| Open, close date passed, last touch exactly 90 days ago, N = 90 | No |
| Open, close date today or later, last touch 200 days ago | No |
| Closed (won or lost), any dates | No |
| Open, close date passed, `Last_Customer_Touch__c` empty | No (unknown is not stale; see open questions) |

`Last_Customer_Touch__c` stands in for activity history. Seed data cannot set the system fields
`LastActivityDate` or `LastModifiedDate`, so a real org would derive this field from activities.

## What the sweep does

| Mode | Effect |
|---|---|
| `DRY_RUN` (default) | Counts the stale opportunities and their total amount. Changes nothing. |
| `APPLY` | Sets them to `Closed Lost` with reason `Stale – auto-closed`, and records the prior values. |

Undo restores the swept records, except records that someone changed after the sweep. Those are
reported as conflicts and left as they are.

## People

| Role | Responsibility |
|---|---|
| Sales ops | Runs dry runs, sets the threshold, reviews the numbers. |
| Approver: holder of the custom permission `Run_Stale_Sweep_Apply` | Starts an apply run or an undo. |

An apply run needs both the flag in `APPLY` and the custom permission. Closing opportunities changes
forecast data, so one switch is not enough.

## Success metric

The count and total amount of open stale opportunities at the threshold fall after an apply run,
with 0 failed rows, and the rollback trigger in [impact.md](impact.md) is not hit.

## Open questions

- **Renewals:** does a renewal opportunity follow the same rule? A renewal often has a future
  contract date and little customer contact. It may need its own threshold or an exclusion.
- **Forecast impact:** should swept opportunities in a committed forecast category, or with a close
  date in the current quarter, be excluded or need a second approval?
- **Never touched:** should an old opportunity with an empty `Last_Customer_Touch__c` count as
  stale? Version 1 says no.

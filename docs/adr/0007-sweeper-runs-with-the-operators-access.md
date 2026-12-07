# 0007. The sweeper runs with the operator's access

Date: 2026-12-07
Status: Accepted

## Context

The sweeper closes revenue records. Apex can run its database work with the operator's access
(`with sharing`, user mode) or with full system access (`without sharing`, system mode). Pipeline
hygiene is an org-wide task, which argues for system access.

## Decision

`with sharing` and user mode for every production query and write of business and audit data. The
one system-mode read is the batch's own `AsyncApexJob` error count.

- The permission sets grant exactly the fields the code uses, and a missing grant fails loudly.
- The custom permission and the flag decide whether a run may start. Record access decides what
  that run may touch. Neither one alone widens the other.

## Consequences

- Operators need access to the whole pipeline to get whole-pipeline numbers.
- Operators need write access to the audit objects, so they can also edit their own audit rows.
- Tests must run as a user with the permission set, not as the default administrator. This also
  proves that the permission sets are sufficient.

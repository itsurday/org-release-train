# 0014. CI tests the Salesforce code in a throwaway scratch org, with quiet account output

Date: 2026-12-08
Status: Accepted

## Context

The repository is public. CI has to prove two things on each change to `main`: the CLI passes its
lint and tests, and the Salesforce metadata deploys to an empty org and passes its Apex tests.

The second needs the Dev Hub. Its SFDX auth URL gives full access to that org, and the Actions log
of a public repository is readable by anyone. `sf` prints usernames, org IDs and domains.

## Decision

- Two jobs. `cli` needs no secret and runs for every pull request, push to `main` and manual run.
  `salesforce` runs only for pushes to `main` and manual runs.
- The auth URL is a repository secret. It reaches `sf` on stdin, never as an argument or a file.
- The workflow token can only read the repository, and checkout does not keep it.
- `scripts/ci-org.sh` captures the output of sign-in and org creation, prints a cleaned error on
  failure, and registers each org's username, ID and domain as masked values for later steps.
  `scripts/ci-org.test.sh` checks this with a fake `sf`.
- Each run creates a one-day scratch org and deletes it in a step that always runs.

Not chosen: a long-lived CI org (it drifts, and hides a deploy that only works on top of an earlier
one), and the JWT sign-in flow with a connected app (better for a team; more setup than one
personal Dev Hub justifies).

## Consequences

- A pull request is not tested against Salesforce before it is merged. A failure shows on `main`.
- Anyone who can push to the repository can read the secret by changing the workflow. This is
  acceptable while one person has write access. With more writers, move the secret to a GitHub
  environment that requires approval.
- Each run uses one of the Dev Hub's daily scratch orgs. If creation times out, the delete step
  may not find the org; it expires after one day.
- Actions are referenced by major version tag, not by commit hash.

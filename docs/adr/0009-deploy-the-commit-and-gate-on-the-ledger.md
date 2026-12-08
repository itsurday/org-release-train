# 0009. Deploy the commit, and gate on the ledger

Status: accepted (2026-12-07)

## Context

`promote` must be able to say that what it deploys is what was validated for a commit. `sf` reads
source files from the project folder, which can hold edits that are not committed. The ledger is the
only record that survives between two commands.

## Decision

- **Source:** sfdx-git-delta writes the changed files of the `to` commit to `.release/<sha>`. That
  folder gets the commit's `sfdx-project.json`, and `sf project deploy validate` runs inside it. The
  test map is also read from the commit.
- **Promotion:** `promote` needs the newest `validate` entry for the same commit and org to be
  `SUCCEEDED`, then quick-deploys its job ID. A later failed validation blocks an earlier success.
- **Deletion:** deleting a custom field or object needs `--allow-destructive` on both commands. A field
  also needs its export file, and the newest export of that field must have succeeded on the same org.
  This is stricter than "the file exists", which an export from another org would satisfy.
- **Processes:** `sf` and git get their arguments as an array, with no shell. On Windows `sf` is a
  `.cmd` file, so the CLI's `bin/run.js` is started with Node. Org names, object names and field names
  are checked against a pattern.
- **Ledger:** one JSON array, replaced through a temporary file. A damaged file stops the step before
  it reaches an org. Messages are scrubbed of tokens, usernames, org IDs and home folders. A refused
  command runs nothing and adds no entry.

## Consequences

- Uncommitted work is never deployed, so a change must be committed before it can be tried.
- The ledger is a local file, not a lock. Two people releasing at the same time, or an edit by hand,
  can defeat the gate. A team would put this check in the pipeline and protect the file.
- An export proves that a command ran, not that the file is complete or can be loaded back.
- `.release/` and `releases/exports/` are ignored by git. Exports hold record data and exist only on
  the machine that ran them. One synthetic file is the exception:
  [ADR 0011](0011-commit-the-synthetic-demo-export.md).

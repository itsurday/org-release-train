# Tooling

| Tool | Version used | Notes |
|---|---|---|
| Salesforce CLI (`@salesforce/cli`) | 2.159.7 | API version 68.0 |
| sfdx-git-delta (sf plugin) | 6.45.1 | Not signed by Salesforce; the installer asks for confirmation |
| Node.js | 26.13.1 on the development machine | The code targets Node 20 or later |

## Install the delta plugin

```bash
sf plugins install sfdx-git-delta@6.45.1
```

## `sf sgd source delta --help` (first lines)

```text
Generate incremental package manifest and source content

USAGE
  $ sf sgd source delta -f <value> [--json] [--flags-dir <value>] [-t <value>]
    [-d] [-o <value>] [-r <value>] [-s <value>...] [-i <value>] [-D <value>] [-n
    <value>] [-N <value>] [-M <value>] [-c <value>] [-W] [-a <value>]
```

Flags the release train is expected to use: `-f` (from), `-t` (to), `-o` (output folder),
`-s` (source folder, `force-app`).

## How the release train calls these tools

- `sf sgd source delta --from <sha> --to <sha> --output-dir .release/<to-sha> --generate-delta
  --source-dir force-app` (sfdx-git-delta 6.45.1). The output folder must already exist.
- `sf project deploy validate` runs inside `.release/<to-sha>`
  ([ADR 0009](adr/0009-deploy-the-commit-and-gate-on-the-ledger.md)).
- If the Windows entry point of the CLI is not next to `sf.cmd`, set `SF_CLI_RUN_JS` to the
  `bin/run.js` file of `@salesforce/cli`.

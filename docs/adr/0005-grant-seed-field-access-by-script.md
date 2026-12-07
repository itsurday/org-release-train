# 0005. Grant access to the seed fields with a script

Status: accepted (2026-12-07)

## Context

A custom field deployed through the Metadata API has no field-level security, so even an
administrator cannot load it. The starting state of `rt-prod-like` must stay small: the three fields
in `manifest/base.xml`. The release train brings everything else later.

## Decision

`scripts/orgs-create.sh` runs `scripts/grant-seed-fields.apex` in both orgs. The script adds read and
edit access to the System Administrator profile's permission set and skips grants that exist.

## Alternatives

- A permission set in `force-app`: it would become part of the release baseline only to serve test
  data loading.
- A profile in the deploy: profile metadata is large and produces noisy deltas.

## Consequences

- The grant is org setup, not release content. It is not in any manifest or delta.
- It is not a model for real users. Their access comes from permission sets shipped in a release.

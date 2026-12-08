#!/usr/bin/env bash
# Removes the weekly dry-run sweep job from one org.
# Usage: bash scripts/unschedule.sh <org-alias>
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ $# -ne 1 ]]; then
  echo "Usage: bash scripts/unschedule.sh <org-alias>" >&2
  exit 2
fi

sf apex run --target-org "$1" --file scripts/unschedule.apex

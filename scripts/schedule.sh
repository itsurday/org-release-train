#!/usr/bin/env bash
# Schedules the weekly dry-run sweep in one org, replacing the job if it is already there.
# Usage: bash scripts/schedule.sh <org-alias>
# The job runs as the user behind the alias, who needs the Stale_Sweep_Operator permission set.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ $# -ne 1 ]]; then
  echo "Usage: bash scripts/schedule.sh <org-alias>" >&2
  exit 2
fi

sf apex run --target-org "$1" --file scripts/schedule.apex

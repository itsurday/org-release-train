#!/usr/bin/env bash
# Starts a stale-pipeline sweep in one org and waits for the result.
# Usage: bash scripts/sweep.sh <org-alias> <DRY_RUN|APPLY>
# The user behind the alias needs the Stale_Sweep_Operator permission set.
set -euo pipefail
cd "$(dirname "$0")/.."

# The mode is pasted into Apex source, so only the two known values get through.
if [[ $# -ne 2 || ! $2 =~ ^(DRY_RUN|APPLY)$ ]]; then
  echo "Usage: bash scripts/sweep.sh <org-alias> <DRY_RUN|APPLY>" >&2
  exit 2
fi
alias_name=$1
mode=$2

source scripts/lib.sh

run_id=$(start_run "$alias_name" "StaleSweepService.start('$mode')")
echo "Started $mode sweep $run_id in $alias_name"

wait_for_run "$alias_name" "$run_id"   "Name, Mode__c, Status__c, Threshold_Days__c, Candidates__c, Candidate_Amount__c, Updated__c, Failed__c"

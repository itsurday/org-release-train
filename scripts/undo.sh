#!/usr/bin/env bash
# Undoes the latest completed APPLY sweep in one org and waits for the result.
# Usage: bash scripts/undo.sh <org-alias>
# The user behind the alias needs the Stale_Sweep_Operator permission set.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ $# -ne 1 ]]; then
  echo "Usage: bash scripts/undo.sh <org-alias>" >&2
  exit 2
fi
alias_name=$1
source scripts/lib.sh

# The same order as SweepUndoService, which refuses any other run.
sweep_id=$(sf data query --target-org "$alias_name" --json --query "SELECT Id FROM Sweep_Run__c \
  WHERE Kind__c = 'SWEEP' AND Mode__c = 'APPLY' AND Status__c = 'Completed' \
  ORDER BY CreatedDate DESC, Name DESC LIMIT 1" |
  node -e '
    const found = JSON.parse(require("fs").readFileSync(0, "utf8")).result.records[0];
    // The Id is pasted into Apex source, so anything that is not an Id is dropped.
    console.log(/^[a-zA-Z0-9]{18}$/.test(found?.Id ?? "") ? found.Id : "");')
if [[ -z $sweep_id ]]; then
  echo "No completed APPLY sweep to undo in $alias_name" >&2
  exit 1
fi

run_id=$(start_run "$alias_name" "SweepUndoService.start('$sweep_id')")
echo "Started undo $run_id of sweep $sweep_id in $alias_name"

wait_for_run "$alias_name" "$run_id" "Name, Status__c, Restored__c, Conflicts__c, Failed__c"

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

# Prints the new run's Id, or the reason the org refused. sf exits non-zero on an Apex
# exception but still prints JSON, so the pipeline status comes from the node step.
start_run() {
  { printf "System.debug(LoggingLevel.ERROR, 'RUN_ID=' + StaleSweepService.start('%s'));\n" "$mode" |
    sf apex run --target-org "$alias_name" --json || true; } |
    node -e '
      const text = require("fs").readFileSync(0, "utf8");
      // Reading Apex from stdin, sf prints a "Start typing" prompt before the JSON.
      const out = JSON.parse(text.slice(text.indexOf("{")));
      const result = out.result ?? out.data ?? {};
      const id = /USER_DEBUG\|[^\n]*RUN_ID=([a-zA-Z0-9]{18})/.exec(result.logs ?? "");
      if (result.success && id) {
        console.log(id[1]);
      } else {
        console.error(result.exceptionMessage || result.compileProblem || out.message || "sf apex run failed");
        process.exit(1);
      }'
}

run_id=$(start_run)
echo "Started $mode sweep $run_id in $alias_name"

fields="Name, Mode__c, Status__c, Threshold_Days__c, Candidates__c, Candidate_Amount__c, Updated__c, Failed__c"

# 120 polls of 5 seconds: about 10 minutes plus query time.
for _ in $(seq 1 120); do
  report=$(sf data query --target-org "$alias_name" --json \
    --query "SELECT $fields FROM Sweep_Run__c WHERE Id = '$run_id'" |
    node -e '
      const run = JSON.parse(require("fs").readFileSync(0, "utf8")).result.records[0];
      console.log(run.Status__c);
      for (const [name, value] of Object.entries(run)) {
        if (name !== "attributes") console.log(`  ${name.replace(/__c$/, "")}: ${value ?? 0}`);
      }')
  status=${report%%$'\n'*}
  if [[ $status == Completed || $status == Failed ]]; then
    echo "${report#*$'\n'}"
    [[ $status == Completed ]]
    exit
  fi
  sleep 5
done

echo "Timed out waiting for sweep $run_id (last status: $status)" >&2
exit 1

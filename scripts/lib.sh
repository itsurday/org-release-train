# Shared by sweep.sh and undo.sh. Source this file; do not run it.

# start_run <org-alias> <apex-expression>
# Runs a service call that returns a Sweep_Run__c Id and prints that Id, or the reason the org
# refused. The expression is pasted into Apex source, so callers pass validated values only.
# sf exits non-zero on an Apex exception but still prints JSON, so the status comes from node.
start_run() {
  { printf "System.debug(LoggingLevel.ERROR, 'RUN_ID=' + %s);\n" "$2" |
    sf apex run --target-org "$1" --json || true; } |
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

# wait_for_run <org-alias> <run-id> <comma-separated-fields>
# Polls until the run ends, prints the fields, and succeeds only when the run is Completed.
# The fields must include Status__c. 120 polls of 5 seconds: about 10 minutes plus query time.
wait_for_run() {
  local report status=unknown
  for _ in $(seq 1 120); do
    report=$(sf data query --target-org "$1" --json \
      --query "SELECT $3 FROM Sweep_Run__c WHERE Id = '$2'" |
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
      return
    fi
    sleep 5
  done
  echo "Timed out waiting for run $2 (last status: $status)" >&2
  return 1
}

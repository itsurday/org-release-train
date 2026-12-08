#!/usr/bin/env bash
# Tests scripts/ci-org.sh with a fake sf, so no org is needed. Run: bash scripts/ci-org.test.sh
set -euo pipefail
cd "$(dirname "$0")/.."

# Joined at run time, so that a repository search for usernames, org IDs or auth URLs finds nothing.
export FAKE_USER="test-abc""@""example.com"
export FAKE_ID="00""DEm000001abcdEAA"
export FAKE_HOST="fake-domain.my.salesforce.com"
export FAKE_AUTH="force:""//client:secret:token@${FAKE_HOST}"
export FAKE_FAIL=0

sf() {
  if [ "$2" = display ]; then
    printf '{"result":{"username":"%s","id":"%s","instanceUrl":"https://%s"}}' "$FAKE_USER" "$FAKE_ID" "$FAKE_HOST"
    return 0
  fi
  if [ "$2" = login ] && [ "$(cat)" != "$FAKE_AUTH" ]; then
    printf '{"name":"NoStdin","message":"the auth URL did not arrive on stdin"}'
    return 1
  fi
  echo "warning on stderr about $FAKE_USER" >&2
  if [ "$FAKE_FAIL" = 1 ]; then
    printf '{"name":"AuthError","message":"%s refused %s in %s at https://%s/x"}' \
      "$FAKE_AUTH" "$FAKE_USER" "$FAKE_ID" "$FAKE_HOST"
    return 1
  fi
  printf '{"status":0,"result":{"username":"%s","orgId":"%s"}}' "$FAKE_USER" "$FAKE_ID"
}
export -f sf

failures=0
check() { # check <description> <command...>
  local description=$1
  shift
  if "$@"; then echo "ok   $description"; else
    echo "FAIL $description"
    failures=$((failures + 1))
  fi
}
has() { [[ "$output" == *"$1"* ]]; }
lacks() { [[ "$output" != *"$1"* ]]; }
only_masks() { ! grep -qv '^::add-mask::' <<<"$output"; }
run() { # run <subcommand>: sets $output and $status
  status=0
  output=$(printf '%s' "$FAKE_AUTH" | bash scripts/ci-org.sh "$1" 2>&1) || status=$?
  # Git Bash on Windows can warn about /tmp when it starts; that line is not from the script.
  output=$(grep -v '^bash[.]exe: warning:' <<<"$output" || true)
}

for command in login create; do
  run "$command"
  check "$command succeeds" [ "$status" -eq 0 ]
  check "$command prints nothing but mask commands" only_masks
  check "$command masks the username" has "::add-mask::$FAKE_USER"
  check "$command masks the org ID" has "::add-mask::$FAKE_ID"
  check "$command masks the 15-character org ID" has "::add-mask::${FAKE_ID:0:15}"
  check "$command masks the instance host" has "::add-mask::$FAKE_HOST"
done

export FAKE_FAIL=1
for command in login create; do
  run "$command"
  check "a failed $command fails the step" [ "$status" -ne 0 ]
  check "a failed $command says why" has "AuthError"
  check "a failed $command hides the username" lacks "$FAKE_USER"
  check "a failed $command hides the org ID" lacks "$FAKE_ID"
  check "a failed $command hides the auth URL" lacks "secret:token"
  check "a failed $command hides the instance host" lacks "$FAKE_HOST"
done

run nonsense
check "an unknown subcommand fails" [ "$status" -ne 0 ]

[ "$failures" -eq 0 ] || { echo "$failures check(s) failed"; exit 1; }
echo "all checks passed"

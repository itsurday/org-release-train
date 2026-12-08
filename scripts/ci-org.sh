#!/usr/bin/env bash
# Signs in to the Dev Hub, or creates the CI scratch org, without naming either account in the log.
# Anyone can read the Actions log of a public repository (ADR 0014).
#
#   bash scripts/ci-org.sh login    the SFDX auth URL of the Dev Hub arrives on stdin
#   bash scripts/ci-org.sh create   creates the scratch org "ci" for one day
set -euo pipefail

# Runs an sf --json command and keeps its output out of the log. A failure prints only the error,
# with accounts removed. stderr is dropped because sf warnings can name the account.
quietly() {
  local out
  if ! out=$("$@" 2>/dev/null); then
    printf '%s' "$out" | node -e '
      let text = "";
      process.stdin.on("data", (d) => (text += d)).on("end", () => {
        let error;
        try { error = JSON.parse(text); } catch { error = { message: "sf failed without a JSON error" }; }
        const message = String(error.message)
          .replace(/force:[/]+\S+/g, "<auth-url>")
          .replace(/[^\s"<>()]+@[^\s"<>()]+/g, "<username>")
          .replace(/\b00D[A-Za-z0-9]{12,15}\b/g, "<org-id>")
          .replace(/https?:[/]+\S+/g, "<url>");
        console.log("sf failed: " + (error.name ?? "Error") + ": " + message);
      });
    '
    return 1
  fi
}

# Tells GitHub Actions to hide this org's username, ID and domain in every later line of the job.
mask() {
  sf org display --target-org "$1" --json 2>/dev/null | node -e '
    let text = "";
    process.stdin.on("data", (d) => (text += d)).on("end", () => {
      let org;
      try { org = JSON.parse(text).result; } catch { process.exit(1); }
      const values = [org.username, org.id, org.id.slice(0, 15), org.instanceUrl, new URL(org.instanceUrl).host];
      for (const value of values) console.log("::add-mask::" + value);
    });
  '
}

case "${1:-}" in
  login)
    # --sfdx-url-stdin stays last, so that no later argument is read as its value.
    quietly sf org login sfdx-url --alias dev-hub --set-default-dev-hub --json --sfdx-url-stdin
    mask dev-hub
    ;;
  create)
    quietly sf org create scratch --definition-file config/project-scratch-def.json \
      --alias ci --duration-days 1 --wait 10 --json
    mask ci
    ;;
  *)
    echo "usage: bash scripts/ci-org.sh login|create" >&2
    exit 2
    ;;
esac

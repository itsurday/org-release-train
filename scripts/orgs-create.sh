#!/usr/bin/env bash
# Creates (or reuses) the two scratch orgs and deploys their starting metadata.
#   rt-uat        gets the full force-app
#   rt-prod-like  gets only manifest/base.xml; the release train brings everything else
set -euo pipefail
cd "$(dirname "$0")/.."

# Succeeds when the alias points to a scratch org that is still active.
is_active() {
  sf org display --target-org "$1" --json 2>/dev/null |
    node -e 'const r = JSON.parse(require("fs").readFileSync(0, "utf8")).result;
             process.exit(r?.status === "Active" ? 0 : 1)' 2>/dev/null
}

ensure_org() {
  if is_active "$1"; then
    echo "Reusing scratch org $1"
  else
    echo "Creating scratch org $1"
    sf org create scratch --definition-file config/project-scratch-def.json --alias "$1" \
      --target-dev-hub dev-hub --duration-days 30 --wait 15
  fi
}

ensure_org rt-uat
ensure_org rt-prod-like

sf project deploy start --source-dir force-app --target-org rt-uat --wait 15
sf project deploy start --manifest manifest/base.xml --target-org rt-prod-like --wait 15

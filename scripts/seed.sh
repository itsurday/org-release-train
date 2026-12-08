#!/usr/bin/env bash
# Loads deterministic synthetic accounts and opportunities into one org.
# Usage: bash scripts/seed.sh <org-alias> <uat|prod-like>
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ $# -ne 2 || ! $2 =~ ^(uat|prod-like)$ ]]; then
  echo "Usage: bash scripts/seed.sh <org-alias> <uat|prod-like>" >&2
  exit 2
fi
alias_name=$1
size=$2

count() {
  sf data query --query "SELECT COUNT() FROM $1" --target-org "$alias_name" --json |
    node -e 'console.log(JSON.parse(require("fs").readFileSync(0, "utf8")).result.totalSize)'
}

# The seed fields are invisible, even to an administrator, until granted (ADR 0005).
sf apex run --file scripts/grant-seed-fields.apex --target-org "$alias_name" >/dev/null

# The import only inserts, so a second load would fail on the unique seed keys.
existing=$(count "Account WHERE Seed_Key__c != null")
if [[ $existing != 0 ]]; then
  echo "$alias_name already has $existing seeded accounts; nothing loaded." >&2
  echo "To reload, delete the org (sf org delete scratch -o $alias_name -p) and run scripts/orgs-create.sh." >&2
  exit 1
fi

[[ -d tools/release-train/node_modules ]] || npm --prefix tools/release-train ci
npm --prefix tools/release-train run train -- seed-gen --size "$size" --as-of "$(date +%F)" --out ../../data

# --line-ending LF matches the generator; the CLI default on Windows is CRLF.
for pair in Account:accounts Opportunity:opportunities; do
  sf data import bulk --sobject "${pair%%:*}" --file "data/${pair##*:}.csv" --line-ending LF \
    --wait 10 --target-org "$alias_name"
done

echo "Accounts:      $(count Account)"
echo "Opportunities: $(count Opportunity)"

#!/usr/bin/env bash
# Replay guide for the release story on rt-prod-like. It only prints the commands, in order.
# It runs nothing: each step needs a person to read the result before the next one.
# Usage: bash scripts/demo.sh
cat <<'GUIDE'
# Run the "train" commands from tools/release-train, the "bash" and "sf" commands from the root.

# 1. Baseline, before the first release
npm run train -- impact --target rt-prod-like --threshold 90 --label before-v1.0.0

# 2. v1.0.0: the sweeper in DRY_RUN, 90 days
npm run train -- plan --from base --to v1.0.0
npm run train -- validate --target rt-uat --from base --to v1.0.0
npm run train -- validate --target rt-prod-like --from base --to v1.0.0
npm run train -- promote --target rt-prod-like --to v1.0.0
npm run train -- smoke --target rt-prod-like

# 3. Dry run: counts only, changes nothing
sf org assign permset -n Stale_Sweep_Operator -o rt-prod-like
bash scripts/sweep.sh rt-prod-like DRY_RUN

# 4. v1.1.0: APPLY, 120 days, Legacy_Stale_Check__c deleted after an export
npm run train -- export --target rt-prod-like --object Opportunity --field Legacy_Stale_Check__c
npm run train -- plan --from v1.0.0 --to v1.1.0
npm run train -- validate --target rt-prod-like --from v1.0.0 --to v1.1.0 --allow-destructive
npm run train -- promote --target rt-prod-like --to v1.1.0 --allow-destructive
npm run train -- smoke --target rt-prod-like

# 5. Apply, then edit 3 swept opportunities by hand (use real Ids)
bash scripts/sweep.sh rt-prod-like APPLY
sf data update record -s Opportunity -i <id> -v "StageName='Prospecting'" -o rt-prod-like
npm run train -- impact --target rt-prod-like --threshold 120 --label after-v1.1.0

# 6. A broken commit fails validation, so nothing is promoted
npm run train -- validate --target rt-prod-like --from v1.1.0 --to demo/broken

# 7. v1.1.1: valid but wrong (7 days). Smoke fails; roll forward to v1.1.0. No sweep here.
npm run train -- validate --target rt-prod-like --from v1.1.0 --to v1.1.1
npm run train -- promote --target rt-prod-like --to v1.1.1
npm run train -- smoke --target rt-prod-like
npm run train -- recover --target rt-prod-like --to v1.1.0

# 8. Undo the sweep; the 3 hand-edited records are conflicts
bash scripts/undo.sh rt-prod-like

# 9. v1.2.0: the weekly dry run. Planned from v1.1.0, which is what the recovery left on the org.
npm run train -- plan --from v1.1.0 --to v1.2.0
npm run train -- validate --target rt-uat --from v1.1.0 --to v1.2.0
npm run train -- validate --target rt-prod-like --from v1.1.0 --to v1.2.0
npm run train -- promote --target rt-prod-like --to v1.2.0
npm run train -- smoke --target rt-prod-like
bash scripts/schedule.sh rt-prod-like

# 10. v1.3.0: the configured report. No Apex changes, so the weekly job can stay scheduled.
npm run train -- plan --from v1.2.0 --to v1.3.0
npm run train -- validate --target rt-uat --from v1.2.0 --to v1.3.0
npm run train -- validate --target rt-prod-like --from v1.2.0 --to v1.3.0
npm run train -- promote --target rt-prod-like --to v1.3.0
npm run train -- smoke --target rt-prod-like

# 11. Release metrics
npm run train -- report
GUIDE

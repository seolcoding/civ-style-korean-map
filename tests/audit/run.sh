#!/bin/zsh
# Hourly audit: run the suite, keep a one-line summary per run in audit/log/.
cd "$(dirname "$0")/.." || exit 1
mkdir -p audit/log
ts=$(date +%Y%m%d-%H%M)
npx playwright test --workers=2 > "audit/log/$ts.txt" 2>&1
tail -3 "audit/log/$ts.txt" | tr '\n' ' ' > audit/log/latest-summary.txt
echo "$ts" >> audit/log/latest-summary.txt
cat audit/log/latest-summary.txt

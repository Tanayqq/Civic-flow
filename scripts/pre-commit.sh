#!/bin/sh
# CivicFlow Pre-Commit Hook: Secret Hygiene Verification
echo "==> Running CivicFlow Secret Hygiene Scan..."
cd "$(git rev-parse --show-toplevel)/backend" || exit 1
npm run check:secrets
STATUS=$?
if [ $STATUS -ne 0 ]; then
  echo "❌ Secret hygiene check failed! Commit rejected."
  exit 1
fi
echo "✅ Secret hygiene scan passed."
exit 0

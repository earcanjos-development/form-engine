#!/usr/bin/env bash
# Publish all packages locally with a single 2FA OTP.
# Usage: OTP=123456 npm run publish:local   (or: OTP=123456 bash scripts/publish-local.sh)
set -euo pipefail
if [ -z "${OTP:-}" ]; then
  echo "OTP env var is required (your 6-digit 2FA code)" >&2
  exit 1
fi
for d in packages/form-* packages/forms; do
  echo "=== publishing $d ==="
  (cd "$d" && npm publish --access public --otp="$OTP")
done

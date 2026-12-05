#!/usr/bin/env bash
# Checks an Android app bundle is signed with Play's upload key (WP15.5, spec 05 section 4.5):
# jarsigner verifies every entry, and the bundle's one signer is the certificate whose SHA-256
# fingerprint is given. Upload keys are self-signed, so jarsigner's -strict, which fails on that,
# isn't used.
#
#   android-upload-check.sh <bundle.aab> <the upload certificate's SHA-256, with or without colons>

set -euo pipefail

aab=$1
want=$(printf '%s' "$2" | tr -d ': ' | tr '[:lower:]' '[:upper:]')
[[ $want =~ ^[0-9A-F]{64}$ ]] || { echo "FAIL  not a SHA-256 fingerprint: '$2'"; exit 1; }

# Here-strings, not pipes: grep -q stops reading at the match, and under pipefail the writer's
# broken pipe would fail the check.
verified=$(jarsigner -verify "$aab" 2>&1) || true
if ! grep -q '^jar verified\.' <<<"$verified"; then
  echo "FAIL  $aab isn't signed, or an entry doesn't match its signature:"
  sed -n '1,20p' <<<"$verified"
  exit 1
fi
echo "PASS  every entry in the bundle is signed"

signers=$(keytool -printcert -jarfile "$aab" | grep -E '^\s*SHA256:' | sed -E 's/^\s*SHA256:\s*//' | tr -d ': ') || true
count=$(grep -c . <<<"$signers" || true)
[ "$count" = 1 ] || { echo "FAIL  $count signers, wanted the upload key alone"; exit 1; }
[ "$signers" = "$want" ] || { echo "FAIL  signed by $signers, not the upload key $want"; exit 1; }
echo "PASS  signed by the upload key ($want)"

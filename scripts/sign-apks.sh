#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-or-later
# Copyright (C) 2026 Edmund P. Valdez
# Signs every APK of one folder with the private release key and puts the result in another folder.
# Use: TIMOTHEOS_KEYSTORE_B64=... TIMOTHEOS_KEYSTORE_PASSWORD=... bash scripts/sign-apks.sh <unsigned folder> <signed folder>
# Stops when the key is missing or wrong, or when it is the old public test key. Never prints the key or the password.
set -euo pipefail
IN="$1"; OUT="$2"
OLD_PUBLIC_KEY=3fa80e46c9579354825cc54b0f90e152ddb59969145fbdc47055b005c77f412e
stop() { echo "::error::$1"; exit 1; }
[ -n "${TIMOTHEOS_KEYSTORE_B64:-}" ] || stop "The secret TIMOTHEOS_KEYSTORE_B64 is missing."
[ -n "${TIMOTHEOS_KEYSTORE_PASSWORD:-}" ] || stop "The secret TIMOTHEOS_KEYSTORE_PASSWORD is missing."
SIGNER=apksigner
if [ -n "${ANDROID_HOME:-}" ]; then SIGNER="$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)/apksigner"; fi
umask 077
KEYDIR=$(mktemp -d); trap 'rm -rf "$KEYDIR"' EXIT
printf '%s' "$TIMOTHEOS_KEYSTORE_B64" | base64 -d > "$KEYDIR/key" 2>/dev/null || stop "TIMOTHEOS_KEYSTORE_B64 is not complete: copy the whole text again."
keytool -list -keystore "$KEYDIR/key" -storepass:env TIMOTHEOS_KEYSTORE_PASSWORD >/dev/null 2>&1 || stop "The key does not open: the password or the key text is wrong."
mkdir -p "$OUT"; n=0
for f in "$IN"/*.apk; do
  [ -e "$f" ] || stop "No APK to sign in $IN."
  o="$OUT/$(basename "$f")"
  "$SIGNER" sign --ks "$KEYDIR/key" --ks-pass env:TIMOTHEOS_KEYSTORE_PASSWORD --key-pass env:TIMOTHEOS_KEYSTORE_PASSWORD --out "$o" "$f"
  print=$("$SIGNER" verify --print-certs "$o" | sed -n 's/.*certificate SHA-256 digest: //p' | sort -u)
  [ -n "$print" ] || stop "$(basename "$o") has no readable signature."
  case "$print" in *"$OLD_PUBLIC_KEY"*) stop "This is the old public test key. Make a new private key." ;; esac
  echo "$(basename "$o") signed; key fingerprint $print"; n=$((n+1))
done
echo "$n APK files signed."

#!/usr/bin/env bash
# Sign Yaya Pet for macOS with a stable identity so Accessibility / Input Monitoring
# permissions survive app updates. Falls back to ad-hoc signing when CI secrets are unset.
set -euo pipefail

APP_PATH="${1:-}"
if [[ -z "$APP_PATH" || ! -d "$APP_PATH" ]]; then
  echo "Usage: scripts/macos-codesign.sh <path/to/App.app>" >&2
  exit 2
fi

BUNDLE_ID="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP_PATH/Contents/Info.plist")"
P12_B64="${MACOS_SIGNING_CERT_P12_BASE64:-}"
P12_PASS="${MACOS_SIGNING_CERT_PASSWORD:-}"

if [[ -n "$P12_B64" && -n "$P12_PASS" ]]; then
  WORK_DIR="$(mktemp -d)"
  trap 'rm -rf "$WORK_DIR"' EXIT
  umask 077
  printf '%s' "$P12_B64" | tr -d '[:space:]' | base64 --decode > "$WORK_DIR/signing.p12"
  printf '%s' "$P12_PASS" > "$WORK_DIR/signing.password"

  RCODESIGN_VER="0.29.0"
  RCODESIGN_URL="https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign/${RCODESIGN_VER}/apple-codesign-${RCODESIGN_VER}-macos-universal.tar.gz"
  curl -fsSL "$RCODESIGN_URL" -o "$WORK_DIR/rcodesign.tar.gz"
  mkdir -p "$WORK_DIR/rcodesign"
  tar -xzf "$WORK_DIR/rcodesign.tar.gz" -C "$WORK_DIR/rcodesign"
  RCODESIGN_BIN="$(find "$WORK_DIR/rcodesign" -name rcodesign -type f -print -quit)"
  chmod +x "$RCODESIGN_BIN"

  CERT_INFO="$("$RCODESIGN_BIN" analyze-certificate --p12-file "$WORK_DIR/signing.p12" --p12-password-file "$WORK_DIR/signing.password" 2>&1)"
  FINGERPRINT="$(printf '%s\n' "$CERT_INFO" | awk '/^SHA-1 fingerprint:/ { print tolower($3); exit }')"
  csreq -r "=identifier \"$BUNDLE_ID\" and certificate leaf = H\"$FINGERPRINT\"" -b "$WORK_DIR/dr.csreq"

  echo "Signing $APP_PATH with stable certificate SHA-1 $FINGERPRINT"
  "$RCODESIGN_BIN" sign \
    --p12-file "$WORK_DIR/signing.p12" \
    --p12-password-file "$WORK_DIR/signing.password" \
    --code-requirements-file "$WORK_DIR/dr.csreq" \
    --timestamp-url none \
    "$APP_PATH" "$WORK_DIR/signed.app"
  rm -rf "$APP_PATH"
  mv "$WORK_DIR/signed.app" "$APP_PATH"
else
  echo "Signing $APP_PATH ad-hoc (set MACOS_SIGNING_CERT_P12_BASE64 & MACOS_SIGNING_CERT_PASSWORD to preserve permissions across updates)"
  codesign --force --deep --sign - --identifier "$BUNDLE_ID" "$APP_PATH"
fi

codesign --verify --strict --all-architectures "$APP_PATH"

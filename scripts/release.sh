#!/usr/bin/env bash
# Build a release .dmg and copy it to the Google Drive release folder.
#
#   scripts/release.sh            # build the current version
#   scripts/release.sh 1.1.0      # bump package.json / Cargo.toml / tauri.conf.json, then build
#
# Release folder: MIRROR_RELEASE_DIR, from the environment or from `.release.local`
# (git-ignored, per machine), e.g. a Google Drive desktop sync folder — a copy there
# is an upload. Without it the dmg is only built.
set -euo pipefail

cd "$(dirname "$0")/.."

# shellcheck disable=SC1091
[[ -f .release.local ]] && source .release.local
RELEASE_DIR=${MIRROR_RELEASE_DIR:-}

if [[ $# -ge 1 ]]; then
  NEW=$1
  [[ $NEW =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || { echo "version must be X.Y.Z" >&2; exit 1; }
  node -e '
    const fs = require("fs"), v = process.argv[1];
    for (const f of ["package.json", "src-tauri/tauri.conf.json"]) {
      const j = JSON.parse(fs.readFileSync(f, "utf8")); j.version = v;
      fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
    }' "$NEW"
  # first `version =` line is the [package] one
  sed -i '' -e "1,/^version = /s/^version = \".*\"/version = \"$NEW\"/" src-tauri/Cargo.toml
  echo "version → $NEW"
fi

VERSION=$(node -p 'require("./package.json").version')
# Universal (Intel + Apple Silicon), ad-hoc signed ("-" in tauri.conf.json).
TARGET=universal-apple-darwin
DMG="src-tauri/target/$TARGET/release/bundle/dmg/Mirror Therapy_${VERSION}_universal.dmg"
rustup target list --installed | grep -q aarch64-apple-darwin || rustup target add aarch64-apple-darwin

# Detach a leftover image from a failed earlier run ("리소스 사용 중").
hdiutil info | awk '/\/Volumes\/Mirror/ {print $1}' | xargs -I{} hdiutil detach {} -force >/dev/null 2>&1 || true

# CI=true skips the Finder/AppleScript layout step (works headless / over Remote Control).
CI=true npm run tauri build -- --target $TARGET --bundles dmg

[[ -f $DMG ]] || { echo "dmg not found: $DMG" >&2; exit 1; }

# Sanity check inside the dmg (Tauri removes the intermediate .app): both architectures, valid signature.
MNT=$(mktemp -d)
hdiutil attach "$DMG" -readonly -nobrowse -mountpoint "$MNT" >/dev/null
trap 'hdiutil detach "$MNT" >/dev/null 2>&1 || true' EXIT
lipo -archs "$MNT/Mirror Therapy.app/Contents/MacOS/mirror"
codesign --verify --deep --strict "$MNT/Mirror Therapy.app"
echo "signature ok"
ENTITLEMENTS=$(codesign -d --entitlements - "$MNT/Mirror Therapy.app" 2>/dev/null)
# network.client: without it WebKit crash-loops in the sandbox and the app shows nothing.
for key in app-sandbox device.camera network.client; do
  [[ $ENTITLEMENTS == *"com.apple.security.$key"* ]] || { echo "missing entitlement: $key" >&2; exit 1; }
  echo "$key entitlement ok"
done
scripts/check-private-api.sh "$MNT/Mirror Therapy.app/Contents/MacOS/mirror"
hdiutil detach "$MNT" >/dev/null; trap - EXIT

if [[ -z $RELEASE_DIR ]]; then
  echo "built → $DMG (no MIRROR_RELEASE_DIR, not copied)"
elif [[ -d $RELEASE_DIR ]]; then
  cp "$DMG" "$RELEASE_DIR/"
  echo "copied → $RELEASE_DIR/$(basename "$DMG")"
else
  echo "release folder not found: $RELEASE_DIR — dmg left at $DMG" >&2
  exit 2
fi

#!/usr/bin/env bash
# Fail if a macOS binary contains the private API names we removed (see src-tauri/vendor/README.md).
#   scripts/check-private-api.sh path/to/binary   (release build; debug builds keep the devtools key)
set -euo pipefail
BIN=$1
[[ -f $BIN ]] || { echo "binary not found: $BIN" >&2; exit 1; }
NAMES='drawsBackground|allowsPictureInPictureMediaPlayback|fullScreenEnabled|developerExtrasEnabled'
NAMES+='|_windowResize[A-Za-z]*Cursor|_helpCursor|_zoom(In|Out)Cursor|busyButClickableCursor|HIServices\.framework'
found=$(strings -a - "$BIN" | grep -oE "$NAMES" | sort -u || true)
syms=$(nm -u "$BIN" 2>/dev/null | grep -oE '_(CGS|SLS)[A-Z][A-Za-z]+' | sort -u || true)
if [[ -n $found$syms ]]; then
  printf 'private API found in %s:\n%s\n' "$BIN" "$found$syms" >&2
  exit 1
fi
echo "no known private API"

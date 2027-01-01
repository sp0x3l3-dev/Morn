#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]] || exit 2
root=$(realpath "${1:?Expected Windows package folder}")
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends clamav clamav-freshclam msitools 7zip
sudo systemctl stop clamav-freshclam.service
# The command-line scanner has no running clamd service to notify.
sudo sed -i '/^NotifyClamd /d' /etc/clamav/freshclam.conf
sudo freshclam --stdout
clamscan --version
mkdir -p "$tmp/nsis" "$tmp/msi"
shopt -s nullglob
exe=("$root"/Morn-*-windows-x64.exe)
msi=("$root"/Morn-*-windows-x64.msi)
[[ ${#exe[@]} == 1 && ${#msi[@]} == 1 ]]
scan() {
  local report count
  count=$(find "$@" -type f | wc -l)
  (( count > 0 ))
  report=$(clamscan --recursive --fail-if-cvd-older-than=3 --alert-exceeds-max=yes --max-scansize=500M --max-filesize=150M "$@" 2>&1) || {
    printf '%s\n' "$report"; return 1
  }
  printf '%s\n' "$report"
  grep -Fxq "Scanned files: $count" <<< "$report"
  grep -Fxq 'Infected files: 0' <<< "$report"
}
scan "$root"
ziptool=$(command -v 7z || command -v 7zz)
"$ziptool" x -y "-o$tmp/nsis" "${exe[0]}"
msiextract -C "$tmp/msi" "${msi[0]}"
mapfile -d '' -t a < <(find "$tmp/nsis" -iname morn.exe -type f -print0)
mapfile -d '' -t b < <(find "$tmp/msi" -iname morn.exe -type f -print0)
[[ ${#a[@]} == 1 && ${#b[@]} == 1 ]]
# Tauri CLI 2.13.1 pins nsis-tauri-utils 0.6.1 (x86-unicode) in
# crates/tauri-bundler/src/bundle/windows/nsis/mod.rs. Review before changing.
mapfile -d '' -t helpers < <(find "$tmp/nsis" -iname nsis_tauri_utils.dll -type f -print0)
[[ ${#helpers[@]} == 1 ]]
helper=fc918620b9b0cf5166bf2d341e961c60a10b27161f668225e6bff41e5371a8b9
printf '%s  %s\n' "$helper" "${helpers[0]}" | sha256sum --check
sha256sum "${a[0]}" "${b[0]}"
python3 - "${a[0]}" "${b[0]}" <<'CHECK'
from pathlib import Path
import os
import sys
a,b = [Path(x).read_bytes() for x in sys.argv[1:]]
print("Launcher sizes", len(a),len(b))
tag = b"__TAURI_BUNDLE_TYPE_VAR_"
if a.count(tag + b"NSS") != 1 or b.count(tag + b"MSI") != 1:
    raise SystemExit("Unexpected Tauri application markers")
if a.replace(tag + b"NSS",tag + b"MSI") == b:
    print("Both launchers match apart from the Tauri package identifier")
elif os.environ.get("PUBLISHER_SIGNED") != "true":
    raise SystemExit("Unexpected differences between unsigned launcher payloads")
else:
    print("Separate Authenticode signatures. Both packages require Windows verification.")
CHECK
find "$tmp" -iname '*.dll' -exec sha256sum {} +
find "$tmp" -type f -printf '%f %s bytes\n'
scan "$tmp"

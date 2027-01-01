#!/usr/bin/env bash
set -euo pipefail
export LC_ALL=C
root=$(realpath "${1:?Expected Windows package folder}")
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
sudo apt-get update -qq
sudo apt-get install -y --no-install-recommends clamav clamav-freshclam msitools 7zip
sudo systemctl stop clamav-freshclam.service
sudo freshclam --stdout
clamscan --version
mkdir -p "$tmp/nsis" "$tmp/msi"
shopt -s nullglob
exe=("$root"/Morn-*-windows-x64.exe)
msi=("$root"/Morn-*-windows-x64.msi)
[[ ${#exe[@]} == 1 && ${#msi[@]} == 1 ]]
scan() {
  clamscan --recursive --fail-if-cvd-older-than=3 --alert-exceeds-max=yes --max-scansize=500M --max-filesize=150M "$@"
}
scan "$root"
ziptool=$(command -v 7z || command -v 7zz)
"$ziptool" x -y "-o$tmp/nsis" "${exe[0]}"
msiextract -C "$tmp/msi" "${msi[0]}"
mapfile -d '' -t a < <(find "$tmp/nsis" -iname morn.exe -type f -print0)
mapfile -d '' -t b < <(find "$tmp/msi" -iname morn.exe -type f -print0)
[[ ${#a[@]} == 1 && ${#b[@]} == 1 ]]
sha256sum "${a[0]}" "${b[0]}"
cmp -- "${a[0]}" "${b[0]}"
find "$tmp" -type f -printf '%f %s bytes\n'
scan "$tmp"

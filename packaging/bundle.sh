#!/usr/bin/env bash
# Build a single-response installer. Private GitHub downloads prompt only once.
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:-dist}
out=$(cd "$out" && pwd)
packages=(pipulse_1.0.0_{armhf,arm64,amd64}.deb)
for name in "${packages[@]}"; do
  [[ -s "$out/$name" ]] || { echo "Missing $name" >&2; exit 1; }
done
tmp=$(mktemp "$out/installer.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
{
  # Preserve the normal installer's setup, validation and installation code.
  sed '/^fetch_pipulse() {/,$d' install.sh
  cat <<'HEADER'
fetch_pipulse() {
  cat > "$work/SHA256SUMS" <<'SUMS'
HEADER
  (cd "$out" && sha256sum "${packages[@]}")
  echo 'SUMS'
  echo '  case "$package" in'
  for name in "${packages[@]}"; do
    printf '    %s) base64 -d > "$work/$package" <<\x27PAYLOAD\x27\n' "$name"
    base64 "$out/$name"
    printf 'PAYLOAD\n      ;;\n'
  done
  echo '    *) echo "Package missing from installer" >&2; exit 1 ;;'
  echo '  esac'
  echo '}'
  sed -n '/^install_pipulse() (/,$p' install.sh
} > "$tmp"
grep -q '^install_pipulse "\$@"$' "$tmp"
bash -n "$tmp"
chmod 755 "$tmp"
mv -f -- "$tmp" "$out/PiPulse-Install.sh"

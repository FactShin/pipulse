#!/usr/bin/env bash
# Package only the supported architectures with generic numeric ownership.
set -euo pipefail
cd "$(dirname "$0")/.."
out=$(cd "${1:-dist}" && pwd)
stage=$(mktemp -d)
trap 'rm -f -- "$stage/PiPulse"/{README.md,install.sh,SHA256SUMS,pipulse_1.0.0_{amd64,arm64,armhf}.deb}; rmdir "$stage/PiPulse" "$stage"' EXIT
mkdir -m 755 "$stage/PiPulse"
install -m 644 "$out"/pipulse_1.0.0_{amd64,arm64,armhf}.deb README.md "$stage/PiPulse/"
install -m 755 packaging/install.sh "$stage/PiPulse/"
(cd "$stage/PiPulse" && sha256sum ./*.deb > SHA256SUMS)
tar --sort=name --numeric-owner --owner=0 --group=0 --mtime=@0 -C "$stage" -cf - PiPulse |
  gzip -n > "$out/PiPulse-Linux.tar.gz"

#!/usr/bin/env bash
# Build from a clean checkout on Linux after npm ci. Requires Go, dpkg-deb and NSIS.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .tools/linux dist
if [[ "${1:-}" != "--package-only" ]]; then
  npm run build
  export CGO_ENABLED=0
  go test ./...
  go vet ./...
  node packaging/notices.mjs
  GOOS=windows GOARCH=amd64 go build -trimpath -buildvcs=false -ldflags '-s -w -H=windowsgui' -o dist/PiPulse.exe .
  for arch in amd64 arm64 arm; do
    GOOS=linux GOARCH="$arch" GOARM=6 go build -trimpath -buildvcs=false -ldflags '-s -w' -o ".tools/linux/$arch" .
  done
fi
makensis -V2 packaging/windows.nsi
bash packaging/deb.sh
cp install.sh install.ps1 README.md NOTICES.txt dist/
bash packaging/bundle.sh dist
cd dist
sha256sum PiPulse.exe PiPulse-Setup.exe PiPulse-Linux.tar.gz PiPulse-Install.sh pipulse_1.0.0_{amd64,arm64,armhf}.deb install.sh install.ps1 > SHA256SUMS
sha256sum -c SHA256SUMS

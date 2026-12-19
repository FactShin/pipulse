#!/bin/sh
set -eu
cd "$(dirname "$0")"
arch=$(dpkg --print-architecture)
case "$arch" in
 armhf|arm64|amd64) ;;
 *) echo "No build available for $arch. Choose armhf, arm64 or amd64." >&2; exit 1;;
esac
sha256sum -c SHA256SUMS
sudo apt install "./pipulse_1.0.0_$arch.deb"
echo "PiPulse is ready at http://127.0.0.1:8731/ on this host."
echo "For a local screen, run pipulse-display --enable and then pipulse-display."
echo "For a phone on a trusted network, run sudo pipulse-pair."

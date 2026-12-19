#!/bin/bash
set -euo pipefail
stage=$(mktemp -d)
tar -xzf dist/PiPulse-Linux.tar.gz -C "$stage"
(cd "$stage/PiPulse" && sha256sum -c SHA256SUMS && sh -n install.sh)
port=18732
for arch in amd64 armhf arm64; do
 p="$stage/PiPulse/pipulse_1.0.0_${arch}.deb"
 test "$(dpkg-deb -f "$p" Architecture)" = "$arch"
 root="$stage/$arch"
 dpkg-deb -R "$p" "$root"
 for script in "$root"/DEBIAN/{postinst,prerm,postrm} "$root"/usr/bin/pipulse-{display,pair}; do sh -n "$script"; test -x "$script"; done
 test -x "$root/usr/bin/pipulse"
 test -r "$root/lib/systemd/system/pipulse.service"
 runner=()
 case "$arch" in
 armhf) runner=(qemu-arm -cpu arm1176);;
 arm64) runner=(qemu-aarch64);;
 esac
 port=$((port+1))
 "${runner[@]}" "$root/usr/bin/pipulse" -port "$port" &
 server=$!
 trap 'kill "$server" 2>/dev/null || true' EXIT
 url="http://127.0.0.1:$port"
 for i in {1..25}; do
  if curl -fs "$url/" | grep -q PiPulse; then break; fi
  sleep 0.4
 done
 curl -fsS "$url/" | grep -q PiPulse
 curl -fsS "$url/api/settings" -H "X-PiPulse: 1" | grep -Fq "${PIHOLE_URL:-http://pi.hole}"
 curl -fsS "$url/api/dashboard" -H "X-PiPulse: 1" --max-time 20 | python3 -c 'import sys,json; data=json.load(sys.stdin); print("live",data["summary"]["queries"]["total"],"queries, DNS blocking",data["dns"]["blocking"]);assert data["summary"]["queries"]["total"]>0'
 echo "PASS $arch"
 kill "$server"; wait "$server" || true; trap - EXIT
done

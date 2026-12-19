#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(pwd)
stage=$(mktemp -d)
mkdir -p dist
for arch in amd64 arm64 armhf; do
 target="$stage/$arch"
 binary="$arch"
 if [ "$arch" = armhf ]; then binary=arm; fi
 mkdir -p "$target"/{DEBIAN,usr/bin,usr/share/doc/pipulse,lib/systemd/system,etc/default}
 install -m755 ".tools/linux/$binary" "$target/usr/bin/pipulse"
 install -m755 packaging/pipulse-{pair,display} "$target/usr/bin/"
 install -m644 packaging/pipulse.service "$target/lib/systemd/system/"
 install -m644 README.md NOTICES.txt "$target/usr/share/doc/pipulse/"
 cat > "$target/etc/default/pipulse" <<'EOF'
# Restart the service after changes. Use the Pi-hole host's own IP.
PIHOLE_URL=http://pi.hole
# PIHOLE_PASSWORD="your application password"
EOF
 chmod 600 "$target/etc/default/pipulse"
 echo /etc/default/pipulse > "$target/DEBIAN/conffiles"
 cat > "$target/DEBIAN/control" <<EOF
Package: pipulse
Version: 1.0.0
Architecture: $arch
Maintainer: PiPulse local build <local@localhost>
Section: net
Priority: optional
Depends: systemd, adduser, curl, ca-certificates
Suggests: chromium
Description: PiPulse local Pi-hole v6 dashboard
 A read-only live DNS dashboard with optional kiosk mode and page inspector.
EOF
 cat > "$target/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if [ "$1" = configure ]; then
 getent passwd pipulse >/dev/null || adduser --system --group --home /var/lib/pipulse --no-create-home pipulse
 if [ -d /run/systemd/system ]; then
  systemctl daemon-reload
  systemctl enable pipulse.service
  systemctl restart pipulse.service
 fi
 echo "PiPulse uses http://127.0.0.1:8731/ and /etc/default/pipulse"
fi
EOF
 cat > "$target/DEBIAN/prerm" <<'EOF'
#!/bin/sh
set -e
if [ "$1" = remove ] && [ -d /run/systemd/system ]; then
 systemctl disable --now pipulse.service
fi
EOF
 cat > "$target/DEBIAN/postrm" <<'EOF'
#!/bin/sh
set -e
if [ "$1" = purge ]; then
 rm -f -- /var/lib/pipulse/pair.key
fi
if [ -d /run/systemd/system ]; then systemctl daemon-reload; fi
EOF
 chmod 755 "$target/DEBIAN/"{postinst,prerm,postrm}
 dpkg-deb --root-owner-group -Zxz -z4 --build "$target" "$root/dist/pipulse_1.0.0_$arch.deb"
done
mkdir -p "$stage/PiPulse"
cp dist/*.deb packaging/install.sh README.md "$stage/PiPulse/"
cd "$stage/PiPulse"
chmod 755 install.sh
sha256sum ./*.deb > SHA256SUMS
tar -czf "$root/dist/PiPulse-Linux.tar.gz" -C "$stage" PiPulse

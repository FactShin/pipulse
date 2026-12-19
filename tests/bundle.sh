#!/usr/bin/env bash
# Exercise the curl pipeline without installing anything on the build host.
set -euo pipefail
cd "$(dirname "$0")/.."
release=$(cd "${1:-dist}" && pwd)
bundle="$release/PiPulse-Install.sh"
work=$(mktemp -d)
trap 'rm -f -- "$work"/{dpkg,apt-get,out}; rmdir -- "$work"' EXIT
real_dpkg=$(command -v dpkg)
export real_dpkg
cat > "$work/dpkg" <<'MOCK'
#!/usr/bin/env bash
if [[ "$1" == --print-architecture ]]; then echo "$test_arch"; else exec "$real_dpkg" "$@"; fi
MOCK
printf '#!/usr/bin/env bash\nexit 20\n' > "$work/apt-get"
chmod +x "$work/dpkg" "$work/apt-get"
export PATH="$work:$PATH" test_arch
for test_arch in armhf arm64 amd64; do
  curl -fsSL "file://$bundle" | bash -s -- --verify-only | tee "$work/out"
  grep -Fq "Verified pipulse_1.0.0_$test_arch.deb" "$work/out"
done
test_arch=arm64
if sed '/^    pipulse_1.0.0_arm64.deb)/{n;s/^..../AAAA/;}' "$bundle" | bash -s -- --verify-only > "$work/out" 2>&1; then
  echo 'Damaged package was accepted' >&2
  exit 1
fi
grep -Fq 'Checksum failed' "$work/out"
echo 'Rejected damaged package'
test_arch=riscv64
if bash "$bundle" --verify-only > "$work/out" 2>&1; then
  echo 'Unsupported architecture was accepted' >&2
  exit 1
fi
grep -Fq 'No PiPulse package' "$work/out"
echo 'Rejected unsupported architecture'

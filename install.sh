#!/usr/bin/env bash
# PiPulse bootstrap for Debian and Raspberry Pi OS. Run as your usual user.
set -euo pipefail

install_pipulse() (
  set -euo pipefail
  local repo=FactShin/pipulse version=1.0.0
  local mode=install arch package work expected digest
  local -a elevate=()
  case "${1:-}" in
    --verify-only) mode=verify ;;
    '') ;;
    *) echo "Usage: bash install.sh [--verify-only]" >&2; exit 2 ;;
  esac

  for cmd in dpkg dpkg-deb sha256sum awk mktemp; do
    command -v "$cmd" >/dev/null || { echo "Missing $cmd. Use Debian or Raspberry Pi OS." >&2; exit 1; }
  done
  arch=$(dpkg --print-architecture)
  case "$arch" in
    armhf|arm64|amd64) ;;
    *) echo "No PiPulse package for $arch. Supported architectures are armhf, arm64 and amd64." >&2; exit 1 ;;
  esac
  if [[ "$mode" == install ]]; then
    [[ -d /run/systemd/system ]] || { echo "PiPulse needs a running systemd instance." >&2; exit 1; }
    if (( EUID != 0 )); then
      command -v sudo >/dev/null || { echo "Install sudo or run this script as root." >&2; exit 1; }
      elevate=(sudo)
    fi
  fi

  work=$(mktemp -d)
  trap 'rm -f -- "$work/$package" "$work/SHA256SUMS"; rmdir -- "$work"' EXIT
  package="pipulse_${version}_${arch}.deb"
  echo "Downloading PiPulse $version for $arch"
  for file in SHA256SUMS "$package"; do
    if command -v gh >/dev/null && gh auth status --hostname github.com >/dev/null 2>&1; then
      gh release download "v$version" -R "$repo" -p "$file" -O - > "$work/$file"
    else
      curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location --retry 2 \
        "https://github.com/$repo/releases/download/v$version/$file" -o "$work/$file"
    fi
  done
  expected=$(awk -v file="$package" '$2 == file { print $1 }' "$work/SHA256SUMS")
  digest=$(sha256sum "$work/$package" | awk '{ print $1 }')
  [[ "$expected" =~ ^[[:xdigit:]]{64}$ && "$expected" == "$digest" ]] ||
    { echo "Checksum failed. PiPulse has not been installed." >&2; exit 1; }
  [[ "$(dpkg-deb -f "$work/$package" Package)" == pipulse &&
     "$(dpkg-deb -f "$work/$package" Version)" == "$version" &&
     "$(dpkg-deb -f "$work/$package" Architecture)" == "$arch" ]] ||
    { echo "Unexpected Debian package metadata." >&2; exit 1; }
  echo "Verified $package"
  if [[ "$mode" == verify ]]; then exit 0; fi

  chmod 711 "$work"
  chmod 644 "$work/$package"
  "${elevate[@]}" apt-get install -y "$work/$package"
  systemctl is-active --quiet pipulse || { echo "Check systemctl status pipulse." >&2; exit 1; }
  echo "Open http://127.0.0.1:8731/ on this computer."
  echo "Pi-hole defaults to http://pi.hole. Edit /etc/default/pipulse to change it, then restart the pipulse service."
  echo "For a phone on your trusted network, run sudo pipulse-pair."
  echo "For an attached display, run pipulse-display --enable in your desktop session."
)

install_pipulse "$@"

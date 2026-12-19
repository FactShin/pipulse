# PiPulse

PiPulse is a live, read-only dashboard for Pi-hole v6. Watch DNS traffic, drill into blocked domains, name clients and compare a website with and without Pi-hole filtering. The dashboard runs on your network and defaults to **http://pi.hole**.

Only the host needs PiPulse installed. A phone, tablet or other computer needs a browser and a pairing link. The packaged app includes the web interface.

## One-line installation

**Raspberry Pi OS or Debian** — paste this into a Linux terminal on the host. If you are using a Windows PC to set up a Pi, connect to the Pi over SSH first. For a Windows installation, use the Windows command below.

```bash
curl -fsSL https://raw.githubusercontent.com/FactShin/pipulse/main/install.sh | bash
```

The script selects the package for your OS, checks its SHA-256 and Debian metadata, then uses apt to install the service. It starts automatically at boot. You may be prompted for your local sudo password. No GitHub account or GitHub CLI is required.

**Windows x64** — [download the setup wizard](https://github.com/FactShin/pipulse/releases/latest/download/PiPulse-Setup.exe) or paste this into Command Prompt (`cmd.exe`) or PowerShell to download and verify it.

```cmd
powershell.exe -NoProfile -Command "& ([scriptblock]::Create((Invoke-RestMethod -UseBasicParsing 'https://raw.githubusercontent.com/FactShin/pipulse/main/install.ps1')))"
```

Open **[PiPulse](http://127.0.0.1:8731/)** on the host. For a phone, choose **Settings → Enable sharing** and scan the QR code. On a headless Pi, run `sudo pipulse-pair`. For a five-inch display, use **Display mode** or follow the kiosk instructions below.

Review [install.sh](install.sh) or [install.ps1](install.ps1) before running downloaded scripts. Both check the SHA-256 value published with the [release](https://github.com/FactShin/pipulse/releases/latest). For a download-only check, replace `| bash` with `| bash -s -- --verify-only` or insert ` -VerifyOnly` just before the Windows command’s closing double quote. These checks verify file integrity. The packages are unsigned.

For an offline Pi, copy [PiPulse-Install.sh](https://github.com/FactShin/pipulse/releases/latest/download/PiPulse-Install.sh) to it and run `bash PiPulse-Install.sh`. This bundle contains all three packages. Apt may still need network access for missing system dependencies.

## Which device should host it?

For continuous use, choose a Raspberry Pi that stays powered and connected. The dashboard service works on Raspberry Pi OS Lite or Debian without a desktop. For a built-in screen, use Raspberry Pi OS with a desktop, Chromium and desktop auto-login. On an older Pi, the browser may be the limiting factor. A headless Pi can serve the dashboard to a phone even if it cannot run a current Chromium build locally.

Windows is also suitable as long as the computer stays awake and the user stays signed in. The ad inspector works best on a machine with a current browser and enough free RAM. Both installations can read the same Pi-hole independently.

## Windows 10 or 11, x64

1. Run [PiPulse-Setup.exe](https://github.com/FactShin/pipulse/releases/download/v1.0.0/PiPulse-Setup.exe). Check the Pi-hole web origin. Leave off /admin. Choose background startup at sign-in if desired.
2. Launch **PiPulse** or **PiPulse Display** from Start. The installed dashboard lives at [127.0.0.1:8731](http://127.0.0.1:8731/). Press F11 for browser fullscreen, or select Display mode from Overview.
3. Use Windows Installed apps to uninstall. The setup and executable are unsigned local builds.

For portable use, double-click **PiPulse.exe** instead. The browser opens and the process remains running after the tab closes. End PiPulse.exe in Task Manager to stop it. Only run one copy per port. The portable command `PiPulse.exe -port 8730` uses the separate preview port.

The installer saves the Pi-hole origin in `%LOCALAPPDATA%\Programs\PiPulse\host.txt`. To change it, edit that file and restart the process. You can also override it with the PIHOLE_URL environment variable or the -pihole flag. If you protect Pi-hole, set PIHOLE_PASSWORD to a Pi-hole application password in the host process environment and restart. Never put the password in a URL or a pairing link.

## Raspberry Pi OS and Debian

Copy [PiPulse-Linux.tar.gz](https://github.com/FactShin/pipulse/releases/download/v1.0.0/PiPulse-Linux.tar.gz) to the Pi and run these commands in the folder containing it.

```sh
tar -xzf PiPulse-Linux.tar.gz
cd PiPulse
./install.sh
```

The installer checks package hashes and selects the package for the installed OS using dpkg. The armhf package targets ARMv6 and later 32-bit Raspberry Pi OS, arm64 targets 64-bit Pi OS, and amd64 targets 64-bit Intel or AMD Debian. The system must use systemd. If you already know the architecture, install just the matching .deb with `sudo apt install ./pipulse_1.0.0_arm64.deb` or its equivalent.

The package creates a pipulse service user and starts a service at boot. Check it with `systemctl status pipulse` and read logs with `journalctl -u pipulse -n 40`. To change the Pi-hole address or add a Pi-hole application password, use `sudoedit /etc/default/pipulse` and then `sudo systemctl restart pipulse`. Keep the file readable only by root. Both the web API and DNS port 53 must point at the same Pi-hole for the filtered browser comparison. Prefer a trusted HTTPS origin when configured. Do not expose PiPulse or Pi-hole to the public internet.

### Dedicated touch display

On the Pi desktop, open [Display mode](http://127.0.0.1:8731/?display) or run the commands below as the desktop user. Install Chromium with `sudo apt install chromium` first if needed.

```sh
pipulse-display --enable
pipulse-display
```

The first command creates a desktop autostart entry. The second opens Chromium in kiosk mode now with a dedicated profile. Use Alt+F4 to close it. Enable desktop auto-login for unattended startup and disable screen blanking in the OS for an always-on panel. The dashboard requests a wake lock where supported. Choose a lower brightness in Settings for night use. Some Raspberry Pi OS desktops use labwc without XDG autostart. If the desktop ignores the entry, run `pipulse-display --disable` and add `/usr/bin/pipulse-display &` on a line of its own in `~/.config/labwc/autostart`.

To remove, first run `pipulse-display --disable` and remove any manually added labwc line, then `sudo apt purge pipulse`. The dedicated Chromium profile stays under your user account.

## Add a phone or another screen

* On the host, open Settings and choose **Enable sharing**. Select the host's Wi-Fi or Tailscale address and scan the QR code with the phone. Anyone with the private link can see clients, domains and query history. Treat it like a password.
* On a headless Pi, `sudo pipulse-pair` prints the links. Use `sudo pipulse-pair --rotate` to invalidate old links or `sudo pipulse-pair --disable` to turn off sharing.
* Use **Add to Home Screen** in the phone browser after pairing. If the home-screen browser uses separate cookie storage, open the pairing link in that browser. Use **Display mode** for the compact screen. Keep the phone powered and configure screen timeout separately when required.
* Sharing is off by default. It listens on current private IPv4 and Tailscale addresses when enabled. Use only on a trusted network. HTTP on a LAN is unencrypted. A firewall or guest Wi-Fi client isolation may prevent connections. Restrict inbound TCP to your trusted devices and never forward the port on a router. If the host changes IP, restart PiPulse and check the new link.
* Installed copies remember sharing across restarts. Portable sharing lasts for the process lifetime. Choose **Disconnect all devices** to revoke access. Paired browsers cannot start a browser test or enable more sharing.

## Dashboard and ad inspector

PiPulse polls the Pi-hole API every 10 seconds by default. It keeps a short-lived cache in memory. The top cards use Pi-hole's rolling summary. Their trend lines use recent complete minutes. Hover, tap or use the arrow keys on the traffic chart to read counts. Select one of the legend items to hide its series. The one-hour view uses complete minutes from the query log when available. Longer views and busy servers use Pi-hole's ten-minute buckets. Select clients to save nicknames in the current browser. Query log filters, pause and pagination are independent of Pi-hole blocking.

The **Ad inspector** is optional. Use a public HTTPS address without personal or sign-in tokens. On the host it opens two separate, temporary browser profiles, with no personal browser cookies. The first resolves through the configured Pi-hole. The second sends the tested hostnames to Cloudflare DNS over HTTPS. Both visits contact the website and can contact third-party services. Neither changes system DNS or disables network protection. URLs, screenshots and raw browsing logs are not saved by PiPulse.

The comparison uses HTTPS port 443 and public IPv4 destinations, captures the first 1,800 pixels after a short wait, and marks likely ad containers. Counts show HTTP 2xx and 3xx responses over request attempts. A failed request, third-party host or list match alone does not prove an ad was present. Some sites change between visits or require scrolling or consent. Pi-hole cannot separate same-domain ads from content using DNS alone. Inspect the screenshots and query history before changing any rules in Pi-hole.

If the browser is unavailable, use the HAR import. Export a sanitized network recording from your own browser's developer tools. PiPulse reads the HAR locally and only submits domain names for list checks. List search is advisory because enabled groups, CNAME chains and other rules affect the actual answer.

## Source and release checks

The workspace contains Go sources and a Vite/React frontend. Build with Go 1.25 or later and Node 24. Use `npm ci`, `npm run build`, `go test ./...` and `go build .`. Web assets are compiled into the executable. The source launcher uses port 8731 and accepts -port, -pihole, -open, -display and -state. Keep the -state file private. Use `go run . -port 8732 -open=false` with `npm run dev` for local development. The browser tests expect Chrome and the dev server, or a BASE_URL pointing to a built dashboard. The optional COMPARE=1 test contacts example.com. The packaging folder contains the build scripts, NSIS installer and systemd files. Installer builds are local and unsigned.

To build release packages on a Linux build host with Go, Node, dpkg-deb and NSIS installed, run `npm ci` followed by `bash packaging/release.sh`. The script runs the Go tests and writes packages, install scripts and checksums to `dist/`. Use `bash tests/packages.sh` on an x64 Linux machine with QEMU user emulation, Python 3 and a reachable Pi-hole to check all three Linux builds.

## References

The [Pi-hole API](https://docs.pi-hole.net/api/) and [session authentication guide](https://docs.pi-hole.net/api/auth/) cover the data connection and app passwords. Raspberry Pi provides [kiosk configuration guidance](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/). See [Cloudflare's DNS over HTTPS documentation](https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/) for the unfiltered comparison resolver.

# Install and run Pastor Blood

[Português (Brasil)](INSTALACAO.md) · **English** · [User guide](../README.en.md)

If you have a private station already, jump to [iPhone and private stations](#iphone-and-private-stations).
To set up your own computer, start with a test project that contains no secrets, production
accounts or confidential files.

> [!WARNING]
> [Blood](https://blood-lang.org/) is in early pre-alpha. Its authors say its cryptography
> and TLS have yet to be audited. Keep the listener on loopback and use this preview for
> private tests only. A paired device can operate agents with the station user's permissions.
> Give each student a separate account and isolated station.

## Prerequisites

Use Linux x86-64 with glibc on the computer. The browser can run on another device.
Install [Herdr Core](https://herdr.dev/core/) and at least one compatible agent to see real
conversations. We tested Core 0.1.23.

- Build and setup tools include Bash, coreutils, util-linux, Git, curl, tar, gzip, unzip,
  awk, sed, pkg-config, a C compiler, Clang with `-std=c23` and LLD with `wasm-ld`.
- Install the development libraries for OpenSSL, SQLite, libfido2, xkbcommon, XCB, XCB RandR,
  Wayland, Fontconfig, FreeType and HarfBuzz. The local window needs Wayland or X11 and a
  Vulkan driver. Install Zenity or KDialog to choose attachments in that window.
- On Arch Linux the build packages are `base-devel git curl unzip clang lld openssl sqlite libfido2 libxkbcommon libxcb wayland fontconfig freetype2 harfbuzz`. Distributions with
  separate headers may use package names ending in `-dev` or `-devel`.

## Install from main

Use a new directory on the computer. If you already cloned the repository, enter its `blood`
directory and start with the prerequisite check. Run as your normal user.

```bash
git clone --depth 1 --branch main https://github.com/Ad3Digital/pastor.git pastor-blood
cd pastor-blood/blood
./scripts/setup-linux.sh --check
./scripts/setup-linux.sh
export PATH="$HOME/.local/bin:$PATH"
pastor-blood-native version
```

Setup downloads [Blood 0.0.19](https://github.com/anomalyco/blood/releases/tag/v0.0.19) and
[wgpu-native v29.0.1.1](https://github.com/gfx-rs/wgpu-native/releases/tag/v29.0.1.1),
checks their SHA-256 hashes and verifies the dependencies pinned in `sdk/package.lock`.
It builds in a temporary directory, installs for your account and prints a `blood-…` ID.
The default toolchain directory is `~/.local/share/pastor-blood-native/toolchain-0.0.19-29.0.1.1`.
Classic Pastor, network routes and system services stay as they were.

If you have OpenCode configured, start it from a test project and check that the Core lists it.
You can also use another agent you already have.

```bash
hc run --bg opencode
hc ls
```

Choose the [local server](#local-server), [your phone](#access-through-tailscale) or the
[Linux window](#linux-window).

## Install from a compiled archive

Use this path only if you received a trusted Linux archive made with `scripts/package-linux.sh`.
Verify the checksums before extraction. The installer expects compiled files in `dist/`.
For a GitHub source checkout follow [Install from main](#install-from-main).

Extract the archive into a private directory and run the following from its root.

```bash
./scripts/install-linux.sh
export PATH="$HOME/.local/bin:$PATH"
pastor-blood-native version
```

The binaries depend on the build system's glibc, SQLite, libcrypto and libfido2 versions.
If the libraries differ, build locally from source. The desktop also needs `libwgpu_native.so`
from the setup toolchain, the system or `$PBHOME/wgpu/lib`.

## Linux window

The **Pastor Blood** application shortcut opens the window. Generate a one-time code in a
private terminal before your first sign-in.

```bash
pastor-blood-native --desktop pair
pastor-blood-native desktop
```

Enter the code within ten minutes. The window uses a dedicated `desktop` registry. Its server
listens on `127.0.0.1:18797` and exits when the window closes.

## Local server

Run these commands in a private terminal. The one-time code expires after ten minutes.
Keep the process running while using the browser.

```bash
pastor-blood-native pair
PASTOR_PORT=18798 pastor-blood-native serve
```

Open [127.0.0.1:18798](http://127.0.0.1:18798/) on the same computer and type the code.
Press Ctrl+C to stop the server. For a managed private installation, use the existing URLs.
The launcher refuses to serve a second copy over a managed private registry.

| Action | Command |
| --- | --- |
| Pair with the primary server | `pastor-blood-native pair` |
| Pair with a managed second server | `pastor-blood-native --next pair` |
| List paired devices on the second server | `pastor-blood-native --next devices` |
| Revoke a device on the primary server | `pastor-blood-native revoke "Device name"` |
| Check the installed interface version | `pastor-blood-native version` |

`--main`, `--next` and `--desktop` select the administrative registry. The optional number after
`pair` sets a device lifetime in days. Otherwise the device stays paired until revoked.
Keep codes and credentials out of messages, links and shared files.

## iPhone and private stations

With Tailscale connected, open your personal HTTPS station URL on your phone. Confirm the
computer name, port and account. Pair your own device and choose **Add to Home Screen** in
Safari's share menu. If the new shortcut asks for another code, generate one on the same
station. On your phone, `127.0.0.1` points to the phone itself.

A saved shortcut always opens its original address and port. To receive an update installed on
that station, go back to **Conversas** or use **Opções → Atualização disponível**. Check the
version at the bottom of **Opções**. An old iOS shortcut may retain a blue icon even with the
red theme active.

Use `/` for passkeys, phone calls and native Safari controls. At `/native/` the Blood SDK draws
the Linux interface on a canvas. Both views on the same origin share the browser token, theme
and drafts.

## Access through Tailscale

Use your own test machine and a free HTTPS port. Inspect existing routes with
`tailscale serve status` before using this example on port `9443`. Both devices need access
to the same private network. See [Tailscale Serve](https://tailscale.com/docs/features/tailscale-serve)
and the [CLI reference](https://tailscale.com/docs/reference/tailscale-cli/serve).

1. Stop the local test server with Ctrl+C if it is using port 18798. Replace both example
   values with the computer's full HTTPS origin and the exact Tailscale login of the phone
   user. Keep the port and omit the trailing slash. Use a private terminal.

```bash
export PATH="$HOME/.local/bin:$PATH"
export PASTOR_ORIGIN='https://workstation.example:9443'
export PASTOR_TRUSTED_USER='student@example.com'
pastor-blood-native pair
PASTOR_PORT=18798 pastor-blood-native serve
```

2. Wait for the server to start. In a second terminal, open the temporary route. Check that
   the displayed HTTPS origin matches the one above before entering the code on your phone.

```bash
tailscale serve --https=9443 http://127.0.0.1:18798
```

3. Follow the [phone guide](#iphone-and-private-stations). When finished, stop Serve first,
   then Pastor, with Ctrl+C in each terminal. To return to local testing, open a new terminal
   without the two exported settings.

The proxy supplies the `Tailscale-User-Login` identity header. For a 403 response, check
the login, origin and port. Avoid a host shared with untrusted users who can reach loopback.
Never expose this service publicly with Funnel. The example uses the `main` registry and one
server per station. For simultaneous servers, separate their origins, ports and state directories.

## Server settings

The `dist/pastor serve` executable reads these variables. The optional `scripts/private.service.in`
template assumes a private origin and an existing state directory. Fill in the title, scope
and release path. The installer leaves the template inactive. Keep the listener local and use
a private HTTPS proxy that supplies a verified identity. A client-supplied header cannot
establish identity.

| Setting | Purpose |
| --- | --- |
| `PASTOR_PORT` | Local port from 1024 to 65535. Default 18797. |
| `PASTOR_ORIGIN` | Exact external origin including scheme and port, with no trailing slash. Defaults to HTTP loopback. |
| `PASTOR_TRUSTED_USER` | Require the named Tailscale login in the identity header. |
| `PASTOR_STATE_DIR` | Private absolute directory per origin, mode 0700. |
| `PASTOR_IMPORT_DIR` | Optional read-only earlier registry. Revocations still apply. |
| `PASTOR_PAIR_SCOPE` | Pairing command label for the client. |
| `PASTOR_STATION` | Short station name in the inbox and station picker. |
| `PASTOR_ASSETS` | Web assets for this server build. Defaults to `dist/www`. |
| `HC_SOCKET` | The user's Herdr Core socket. |
| `PASTOR_READ_ONLY=1` | Disable writes including pairing by POST. Pair first. |
| `PASTOR_CODEX_VOICE=1` | Offer calls on the phone. Requires HTTPS, microphone access, WebRTC and a compatible Codex account. |

Two servers sharing the same Core socket can see the same processes. Keep their registries
and access settings separate. Uploads are stored in the server's private area. The HTTP body
limit is 8 MiB. Accepted formats include UTF-8 text, PDF, PNG, JPEG, GIF, HEIC, AVIF and WebP.

## Choose a worker, reviewer and station

Each state directory may contain a `profiles.json` file up to 64 KiB. The launcher uses
`~/.local/state/pastor-blood-native/{main,next,desktop}/` under the default XDG settings.
Here are two example profiles and a fictional second station.

```json
{
  "profiles": [
    { "title": "DeepSeek Flash", "agent": "opencode", "model": "opencode/deepseek-v4.1-flash-free", "role": "work" },
    { "title": "Astra", "agent": "codex", "model": "gpt-6.3-astra", "role": "review" }
  ],
  "stations": [
    { "title": "Another station", "origin": "https://workstation.example:8443" }
  ]
}
```

Use model IDs available on your computer. Check the active model and pricing before sending.
An ID containing `free` does not guarantee a zero price. The program must be in the service's
PATH. Pastor accepts up to 20 profiles and 16 HTTPS stations. Station origins exclude paths,
credentials, queries and fragments.

In OpenCode 2 a profile starts a `--standalone` instance with `OPENCODE_CONFIG_CONTENT` scoped
to that process. The first send shows the requested model and the terminal's model name.
If the screen changes before confirmation, check again. Other supported programs receive
`--model` as a separate argument. Reasoning options and menus depend on the program. Existing
sessions keep their global configuration.

## Voice

In Codex, tap the phone icon when the station offers phone calls. The browser asks for microphone
permission. The computer uses the account in `$CODEX_HOME/auth.json` or `~/.codex/auth.json` to
start the provider session. Calls send audio to the provider and may count against the account
quota. Sending a text task requires confirmation. The computer option uses F8. Antigravity's
`/voice live` and `/voice stop` control the computer microphone.

## Update and roll back

From `blood` in a clean checkout, record the current commit and pull only a fast-forward update.
If Git reports divergence, keep your work and use a new clone.

```bash
git rev-parse HEAD
git pull --ff-only origin main
./scripts/setup-linux.sh
~/.local/bin/pastor-blood-native version
```

For a previous Blood revision, run `git worktree add --detach ../pastor-previous <commit>` from
the repository root. Run `./scripts/setup-linux.sh` in that copy's `blood` directory. Keep the
recorded revision locally if you use a shallow clone. Restart the server with the same origin
and check pairing. To return to classic Pastor, stop the preview and use your classic shortcut
and command.

The installer checks SHA-256 manifests, keeps builds under `~/.local/share/pastor-blood-native/releases/`
and updates the `current` link. Reopen the desktop window. A service pinned to one directory
stays there until its administrator changes and restarts it. Check the origin, health, pairing
and permissions after a switch.

Each station shows an in-app notice when its client reads a new interface version. Each
independent computer needs its administrator to install the approved version locally.

## Build manually

For development, set `PBHOME` to the toolchain set up above or provide Blood 0.0.19 and
wgpu-native v29.0.1.1 yourself. Make `webgpu.h` and `wgpu.h` available in
`$PBHOME/wgpu/include/webgpu/` and `libwgpu_native.so` in `$PBHOME/wgpu/lib/`.

```bash
export PBHOME="${XDG_DATA_HOME:-$HOME/.local/share}/pastor-blood-native/toolchain-0.0.19-29.0.1.1"
export PATH="$PBHOME/sdk/bin:$PBHOME/lld/usr/bin:$PATH"
export LD_LIBRARY_PATH="$PBHOME/wgpu/lib:$PBHOME/lld/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
blood --version
./build.sh sdk
./build.sh all build
./scripts/install-linux.sh
```

Each release target uses a clean compiler cache. Build `surface` before `mobile` so the
interface ID covers both views. The installation manifest also covers the native binaries.
See `docs/blood/` and `docs/LICENSE-geist.txt` for third-party notices.

## Save an archive

After a full local build, `./scripts/package-linux.sh` produces source and Linux x86-64 archives
and `SHA256SUMS.txt` under `.build/packages/<version>/`. Use a fresh destination directory
as an argument to change the output. Check the provenance of the hash list, then run
`sha256sum -c SHA256SUMS.txt` before extracting either archive.

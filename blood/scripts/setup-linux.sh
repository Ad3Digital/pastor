#!/usr/bin/env bash
# Student install from a checkout. Fetch only pinned build inputs. Leave the
# classic CLI, system packages, network routes and service manager alone.
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."
fail() { printf 'Pastor Blood: %s\n' "$*" >&2; exit 1; }
case "$#" in
  0) ;;
  1) [[ "$1" == --check ]] || fail 'Usage: ./scripts/setup-linux.sh [--check]' ;;
  *) fail 'Usage: ./scripts/setup-linux.sh [--check]' ;;
esac
[[ $(uname -sm) == 'Linux x86_64' ]] || fail 'Requires Linux x86-64.'
[[ $EUID -ne 0 ]] || fail 'Run as your own user, without sudo.'
for tool in cc clang wasm-ld pkg-config git curl tar gzip unzip sha256sum flock awk sed; do
    command -v "$tool" >/dev/null || fail "Install $tool first. See docs/INSTALLATION.md."
done
libs=(libcrypto sqlite3 libfido2 xkbcommon xcb xcb-randr wayland-client fontconfig freetype2 harfbuzz)
pkg-config --print-errors --exists "${libs[@]}" || fail 'Missing development files. See docs/INSTALLATION.md.'
clang -std=c23 -x c -fsyntax-only /dev/null || fail 'Clang with -std=c23 is required.'
wasm-ld --version
if ! command -v hc >/dev/null; then
    printf '%s\n' 'Install Herdr Core and start an agent to populate the inbox.' >&2
fi
if [[ ${1:-} == --check ]]; then exit 0; fi

data="${XDG_DATA_HOME:-$HOME/.local/share}/pastor-blood-native"
[[ "$data" == /* && ! -L "$data" ]] || fail 'Invalid data directory.'
mkdir -p -- "$data"
[[ -O "$data" && $(stat -c %a "$data") == 700 ]] || fail 'Data directory must be private (0700).'
exec 8>"$data/.setup.lock"
flock -n 8 || fail 'Another setup is already running.'
export PBHOME="$data/toolchain-0.0.19-29.0.1.1"
temp=$(mktemp -d "$data/.setup-XXXXXXXX")
cleanup() { find "$temp" -depth -delete; }
trap cleanup EXIT
fetch() {
    local url=$1 expected=$2 archive=$3
    curl --proto '=https' --proto-redir '=https' --fail --location --show-error \
        --silent --retry 3 --connect-timeout 20 -o "$archive" "$url"
    printf '%s  %s\n' "$expected" "$archive" | sha256sum -c --quiet -
}
if [[ ! -e "$PBHOME" && ! -L "$PBHOME" ]]; then
    echo 'Downloading Blood 0.0.19 and wgpu-native v29.0.1.1 and checking SHA-256…'
    fetch https://github.com/anomalyco/blood/releases/download/v0.0.19/blood-0.0.19-linux-x86_64.tar.gz \
        1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8 "$temp/sdk.tar.gz"
    fetch https://github.com/gfx-rs/wgpu-native/releases/download/v29.0.1.1/wgpu-linux-x86_64-release.zip \
        95a4d90c071005a98d03eab348beaa6b07e16eb00d1dcdb9f8348f75eb97ec5a "$temp/wgpu.zip"
    mkdir -p "$temp/tools"/{sdk/bin,wgpu}
    tar -xzf "$temp/sdk.tar.gz" --no-same-owner -C "$temp/tools/sdk/bin"
    unzip -q "$temp/wgpu.zip" 'include/webgpu/*.h' lib/libwgpu_native.so -d "$temp/tools/wgpu"
    (cd "$temp/tools" && find sdk wgpu -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum >SHA256SUMS)
    mv -T -- "$temp/tools" "$PBHOME"
fi
[[ -d "$PBHOME" && ! -L "$PBHOME" && -O "$PBHOME" ]] || fail 'Invalid local toolchain directory.'
(cd "$PBHOME" && sha256sum -c --quiet SHA256SUMS) || fail 'Local toolchain failed verification.'
export PATH="$PBHOME/sdk/bin:$PATH"
blood --version
# A clean, private build avoids stale web assets, binaries or compiler caches
# from a different branch. The source checkout can even be read-only.
mkdir -p "$temp/project/sdk"
cp -R build.sh src assets scripts docs LICENSE TRADEMARKS.md "$temp/project/"
cp sdk/package.{blood,lock} "$temp/project/sdk/"
cp sdk/package.lock "$temp/expected.lock"
cd "$temp/project"
./build.sh sdk
cmp "$temp/expected.lock" sdk/package.lock || fail 'The dependency lock changed during fetch.'
./build.sh all build
./scripts/install-linux.sh
"$HOME/.local/bin/pastor-blood-native" version
echo 'Ready. Run ~/.local/bin/pastor-blood-native pair in a private terminal.'

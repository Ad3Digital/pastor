#!/usr/bin/env bash
# User-local install. Works from the project root and the Linux archive.
# This never changes any network or systemd setting.
set -euo pipefail
umask 077
cd -- "$(dirname -- "$0")/.."
[[ -x dist/pastor && -x dist/pastor-desktop && -s dist/www/native/surface.wasm && -s dist/www/pastor.wasm ]] || {
    printf 'Compile com ./build.sh all build antes de instalar.\n' >&2
    exit 1
}
[[ -r scripts/pastor-blood-native && -r LICENSE ]] || exit 1
data="${XDG_DATA_HOME:-$HOME/.local/share}/pastor-blood-native"
state="${XDG_STATE_HOME:-$HOME/.local/state}/pastor-blood-native"
bin="$HOME/.local/bin"
apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
cli="$bin/pastor-blood-native"
launcher="$apps/pastor-blood-native.desktop"
[[ "$data" == /* && "$state" == /* && "$HOME" == /* ]] || exit 2
if [[ -e $cli || -L $cli ]]; then
    [[ -L $cli && "$(readlink -- "$cli")" == "$data/current/scripts/pastor-blood-native" ]] || {
        echo 'O comando local já existe e pertence a outra instalação.' >&2
        exit 1
    }
fi
if [[ -e "$launcher" ]] && ! grep -Fqx 'X-Pastor-Runtime=Blood' "$launcher"; then
    echo 'O atalho local já pertence a outra instalação.' >&2
    exit 1
fi
[[ ! -L $data && ! -L $state ]] || exit 2
mkdir -p -- "$bin" "$apps" "$data/releases" "$state"
for dest in "$data" "$state" "$data/releases"; do
    [[ -O "$dest" && ! -L "$dest" && "$(stat -c %a "$dest")" == 700 ]] || {
        echo 'A instalação precisa de pastas privadas (0700).' >&2; exit 1;
    }
done
exec 9>"$data/.install.lock"
flock -n 9
id=$(cat dist/www/build.txt)
[[ "$id" =~ ^blood-[a-f0-9]{12}$ ]] || exit 1
stage=$(mktemp -d "$data/releases/.stage-XXXXXX")
# Temporary installation paths are unique and always owned by this process.
cleanup() {
    if [[ -n "$stage" && "$stage" == "$data"/releases/.stage-* && ! -L "$stage" ]]; then
        find "$stage" -depth -delete
    fi
}
trap cleanup EXIT
install -m 700 -D scripts/pastor-blood-native "$stage/scripts/pastor-blood-native"
install -m 600 LICENSE TRADEMARKS.md "$stage"
install -m 600 -D docs/LICENSE-geist.txt "$stage/docs/LICENSE-geist.txt"
install -m 600 -D -t "$stage/docs/blood" docs/blood/{LICENSE,THIRD-PARTY-NOTICES.md,UNICODE-LICENSE.txt}
mkdir "$stage/dist"
install -m 700 dist/pastor dist/pastor-desktop "$stage/dist"
if [[ -n "$(find dist/www ! -type f ! -type d -print -quit)" ]]; then exit 1; fi
cp -R dist/www "$stage/dist/www"
(
    cd "$stage"
    export LC_ALL=C
    find dist scripts docs LICENSE TRADEMARKS.md -type f -print0 | sort -z | xargs -0 sha256sum >MANIFEST.sha256
)
digest=$(sha256sum "$stage/MANIFEST.sha256")
version="$id-${digest:0:12}"
dest="$data/releases/$version"
if [[ -e "$dest" ]]; then
    [[ -d "$dest" && ! -L "$dest" ]] || exit 1
    cmp "$stage/MANIFEST.sha256" "$dest/MANIFEST.sha256"
    (cd "$dest" && sha256sum -c --quiet MANIFEST.sha256)
else
    mv -T "$stage" "$dest"
    stage=''
fi
ln -s -- "releases/$version" "$data/.current-$$"
mv -Tf -- "$data/.current-$$" "$data/current"
if [[ ! -L "$cli" ]]; then ln -s -- "$data/current/scripts/pastor-blood-native" "$cli"; fi
cat >"$apps/.pastor-blood-native-$$" <<EOF
[Desktop Entry]
Type=Application
Name=Pastor Blood
Comment=Conversas com agentes na Blood Native UI
Exec="$cli" desktop
Icon=$data/current/dist/www/icon-512.png
Terminal=false
Categories=Development;
X-Pastor-Runtime=Blood
EOF
mv -T -- "$apps/.pastor-blood-native-$$" "$launcher"
printf 'Pastor Blood instalado em %s\n' "$dest"

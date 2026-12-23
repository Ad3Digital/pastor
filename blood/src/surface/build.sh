#!/usr/bin/env bash
# Compile the optional browser window from the same sources as the desktop.
set -euo pipefail
cd -- "$(dirname -- "$0")/../.."
root=$PWD
PBHOME="${PBHOME:-$HOME/.local/share/pastor-blood}"
export PATH="$PBHOME/sdk/bin:$PBHOME/lld/usr/bin:$PATH" LD_LIBRARY_PATH="$PBHOME/lld/usr/lib:${LD_LIBRARY_PATH:-}"
[[ "$(blood --version)" == 'blood 0.0.19 '* ]] || { echo 'Blood 0.0.19 required' >&2; exit 2; }
stage="$root/.build/surface-check"
out="${SURFACE_OUT:-$root/dist/www/native}"
project="$stage/pkg/pastor"
source_dir="$root/src/surface"
mkdir -p "$project"
members='"pkg/pastor"'
while read -r digest path; do
    [[ $path == pkg/* && $path != *..* && $digest =~ ^[0-9a-f]{64}$ ]] || exit 2
    case "$path" in pkg/abi|pkg/ui|pkg/ui/*|pkg/verify) ;; *) continue ;; esac
    src="$root/sdk/.blood/pkgs/$digest"
    [[ -f "$src/package.blood" ]] || { echo 'Run ./build.sh sdk first' >&2; exit 1; }
    target="$stage/$path"
    if [[ ! -e "$target/.locked-$digest" ]]; then
        mkdir -p "$target"
        cp -R "$src"/. "$target/"
        touch "$target/.locked-$digest"
    fi
    members="$members, \"$path\""
done < <(awk -F'"' '/hash: "blake3:/{hash=substr($2,8)} /path: "pkg\//{print hash, $2}' sdk/package.lock)
printf 'Workspace { members: [%s] }\n' "$members" > "$stage/workspace.blood"

declare -A keep=()
for source in src/common/*.blood src/client/*.blood src/desktop/view_*.blood src/surface/*.blood; do
    name=${source##*/}
    [[ "$name" == *_tests.blood ]] && continue
    [[ ! -v "keep[$name]" ]] || { echo "duplicate $name" >&2; exit 2; }
    keep[$name]=1
    cmp -s "$source" "$project/$name" || cp "$source" "$project/$name"
done
for old in "$project"/*.blood; do
    name=${old##*/}
    [[ -v "keep[$name]" ]] || rm -- "$old"
done

flags=()
database="$stage/db"
case "${1:-build}" in
    stage) exit 0 ;;
    check|lint) cd "$stage"; exec blood --db "$stage/db" "$1" pkg/pastor/ ;;
    dev) ;;
    build)
        flags+=(--release)
        database=$(mktemp -d "${TMPDIR:-/tmp}/pastor-surface-release.XXXXXXXX")
        trap 'find "$database" -depth -delete' EXIT ;;
    *) echo 'usage: src/surface/build.sh [build|dev|check|lint|stage]' >&2; exit 2 ;;
esac
(cd "$stage" && blood --db "$database" build pastor --emit cdylib --target wasm32-unknown-unknown "${flags[@]}" -o surface.wasm)
mkdir -p "$out"
cp "$source_dir"/{index.html,platform.js} "$stage/surface.wasm" "$out/"
install -m 0644 "$stage/pkg/ui/linux/shaders.wgsl.inc" "$out/ui.wgsl"
bash "$source_dir/runtime.sh" "$stage/pkg/ui/web/js" "$out"
gzip -n -9 -c "$out/surface.wasm" > "$out/surface.wasm.gz"

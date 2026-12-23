#!/usr/bin/env bash
# Compile in an isolated workspace. No Node, React or Bun (including the build).
set -euo pipefail
cd -- "$(dirname -- "$0")"
root="$PWD"
PBHOME="${PBHOME:-$HOME/.local/share/pastor-blood}"
export PATH="$PBHOME/sdk/bin:$PBHOME/lld/usr/bin:$PATH"
export LD_LIBRARY_PATH="$PBHOME/wgpu/lib:$PBHOME/lld/usr/lib:${LD_LIBRARY_PATH:-}"
[[ "$(blood --version)" == 'blood 0.0.19 '* ]] || { echo 'Blood 0.0.19 required' >&2; exit 2; }
platform=${1:-host}
action=${2:-build}
case "$platform" in
    sdk) cd sdk; exec blood pkg fetch ;;
    all)
        for part in surface mobile host desktop; do
            if [[ $part == surface && $action == test ]]; then continue; fi
            "$root/build.sh" "$part" "$action"
        done
        exit ;;
    surface) exec "$root/src/surface/build.sh" "$action" ;;
    host|mobile|desktop) ;;
    *) echo 'use ./build.sh sdk|all|host|mobile|desktop|surface [build|test|check|lint|dev|stage]' >&2; exit 2 ;;
esac
out="$root/.build/$platform"
project="$out/pkg/pastor"
mkdir -p "$project" "$root/dist/www"
members='"pkg/pastor"'
while read -r digest path; do
    [[ $path == pkg/* && $path != *..* && $digest =~ ^[0-9a-f]{64}$ ]] || exit 2
    src="$root/sdk/.blood/pkgs/$digest"
    [[ -e "$src/package.blood" ]] || { echo 'Run ./build.sh sdk first' >&2; exit 1; }
    target="$out/$path"
    if [[ ! -f "$target/.locked-$digest" ]]; then
        mkdir -p "$target"
        cp -R "$src"/. "$target/"
        touch "$target/.locked-$digest"
    fi
    members="$members, \"$path\""
done < <(awk -F'"' '/hash: "blake3:/{hash=substr($2,8)} /path: "pkg\//{print hash, $2}' sdk/package.lock)
printf 'Workspace { members: [%s] }\n' "$members" >"$out/workspace.blood"
if [[ "$platform" == desktop ]]; then
    ui="$out/pkg/ui"
    mkdir -p "$ui/linux"/{webgpu,lib}
    sed -i 's|ld_flags: \["-L/usr/local/lib", "-Wl,-rpath,/usr/local/lib"\]|lib_dirs: ["linux/lib"]|' "$ui/package.blood"
    # Unit tests exercise the headless scenes. The compiler isolates test
    # subprocesses from LD_LIBRARY_PATH when cutting over from the VM. The
    # separate window test launches the production Vulkan build under Xvfb.
    sed -i 's/"-DUI_LINUX_HAS_WGPU=0", //g' "$ui/package.blood"
    if [[ "$action" == test ]]; then
        sed -i '/c_flags: \["-std=c23", "-I\/usr\/include\/freetype2"/s/\["-std=c23", /["-std=c23", "-DUI_LINUX_HAS_WGPU=0", /' "$ui/package.blood"
        grep -Fq '"-DUI_LINUX_HAS_WGPU=0"' "$ui/package.blood"
    fi
    cp -u "$PBHOME"/wgpu/include/webgpu/{webgpu,wgpu}.h "$ui/linux/webgpu/"
    cp -u "$PBHOME"/wgpu/lib/libwgpu_native.so "$ui/linux/lib/"
fi
shopt -s nullglob
sources=(src/common/*.blood src/"$platform"/*.blood)
if [[ "$platform" != host ]]; then sources+=(src/client/*.blood); fi
declare -A keep=()
for source in "${sources[@]}"; do
    name=${source##*/}
    [[ ! -v "keep[$name]" ]] || { echo "duplicate $name" >&2; exit 2; }
    keep[$name]=1
    cmp -s "$source" "$project/$name" || cp "$source" "$project/$name"
done
for old in "$project"/*.blood; do
    [[ -v "keep[${old##*/}]" ]] || rm -- "$old"
done
cd "$out"
if [[ "$platform" == desktop && "$action" == test ]]; then
    export LD_LIBRARY_PATH="$out/pkg/ui/linux/lib:$LD_LIBRARY_PATH" BLOOD_TEST_VM=1
fi
case "$action" in
  stage) exit ;;
  test|check|lint) shift 2; exec blood "$action" pkg/pastor/ "$@" ;;
  dev|build) ;;
  *) exit 2 ;;
esac
flags=()
database=()
# Incremental stores can retain a previous symbol order. Never inherit a
# development or test store when calculating the public asset fingerprint.
if [[ $action == build ]]; then
    flags+=(--release)
    release_cache=$(mktemp -d "${TMPDIR:-/tmp}/pastor-$platform-release.XXXXXXXX")
    trap 'find "$release_cache" -depth -delete' EXIT
    database=(--db "$release_cache")
fi
case "$platform" in
    host) blood "${database[@]}" build pastor.main "${flags[@]}" -o "$root/dist/pastor" ;;
    desktop) blood "${database[@]}" build pastor.main "${flags[@]}" -o "$root/dist/pastor-desktop" ;;
    mobile)
        cp -R "$root/assets"/. "$root/dist/www/"
        blood "${database[@]}" build pastor --emit cdylib --target wasm32-unknown-unknown "${flags[@]}" -o "$root/dist/www/pastor.wasm"
        cd "$root/dist/www"
        # Fingerprint the exact bytes served, independently of the build time.
        export LC_ALL=C
        extra=()
        native=false
        if [[ -s native/surface.wasm && -s native/index.html ]]; then
            native=true
            extra=(native/*.wasm native/*.html native/*.css native/*.js native/*.wgsl)
        fi
        id=$(sha256sum -- pastor.wasm index.html shell.css platform.js media.js sw.js manifest.webmanifest *.svg *.png *.woff2 "${extra[@]}" | sha256sum)
        printf 'blood-%.12s\n' "$id" >build.txt
        printf '{"id":"blood-%.12s","native":%s}\n' "$id" "$native" >build-info.json
        gzip -n -9 -c pastor.wasm >pastor.wasm.gz
        ;;
esac

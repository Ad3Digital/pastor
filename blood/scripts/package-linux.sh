#!/usr/bin/env bash
# Offline export from a built tree. Explicit file lists avoid packaging
# developer state, package caches, credentials or per-station settings.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
export LC_ALL=C
umask 077
id=$(cat dist/www/build.txt)
[[ "$id" =~ ^blood-[a-f0-9]{12}$ ]] || exit 1
[[ -x dist/pastor && -x dist/pastor-desktop && -s dist/www/native/surface.wasm ]] || exit 2
dest=${1:-".build/packages/$id"}
mkdir -p -- "$dest"
[[ -O "$dest" && ! -L "$dest" ]] || exit 2
source_file="Pastor-$id-fontes.tar.gz"
linux_file="Pastor-$id-linux-x86_64.tar.gz"
for name in "$source_file" "$linux_file" SHA256SUMS.txt; do
    if [[ -e "$dest/$name" || -L "$dest/$name" ]]; then
        echo 'Escolha uma pasta de saída nova para preservar o pacote existente.' >&2
        exit 2
    fi
done
common=(LICENSE TRADEMARKS.md README.md README.en.md docs/{LICENSE-geist.txt,*.md,medicoes.json,medicoes-main.json} docs/blood/{LICENSE,THIRD-PARTY-NOTICES.md,UNICODE-LICENSE.txt})
code=(.gitignore build.sh assets/*.{css,js,svg,woff2,html,png,webmanifest}
      sdk/{ANOMALY-LICENSE,package.blood,package.lock} scripts/{*.sh,*.in,pastor-blood-native}
      tests/*.{py,mjs,sh} src/*/*.blood src/surface/*.{css,html,js,md,sh})
bin=(dist/pastor dist/pastor-desktop dist/www/*.{css,js,svg,woff2,html,png,webmanifest,wasm,wasm.gz}
     dist/www/build{.txt,-info.json} dist/www/native/*.{css,js,html,wasm,wasm.gz,wgsl}
     scripts/{install-linux.sh,private.service.in,pastor-blood-native})
emit() {
    local archive=$1 name
    shift
    for name in "$@"; do
        [[ -f "$name" && ! -L "$name" ]] || { echo "Arquivo inválido em $name" >&2; return 1; }
    done
    printf '%s\0' "$@" | sort -zu |
        tar --format=gnu --no-recursion --owner=0 --group=0 --numeric-owner --mtime=@0 \
        --transform="s,^,Pastor-$id/," -cf - --null -T - | gzip -n -9 >"$dest/$archive"
}
emit "$source_file" "${common[@]}" "${code[@]}"
emit "$linux_file" "${common[@]}" "${bin[@]}"
cd -- "$dest"
sha256sum -- "$source_file" "$linux_file" >SHA256SUMS.txt
sha256sum --quiet -c SHA256SUMS.txt
printf '%s\n' "$source_file" "$linux_file"

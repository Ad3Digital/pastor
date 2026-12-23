#!/usr/bin/env bash
# Local validation. No installed URLs, credentials, models or user browser
# profiles are used. "upgrade" and "compare" require a copy of the preceding UI.
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
umask 077
mkdir -p .build/results
export PBHOME="${PBHOME:-$HOME/.local/share/pastor-blood}"
export LD_LIBRARY_PATH="$PBHOME/wgpu/lib:$PBHOME/lld/usr/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
unset TEST_PRESET OC_HOST_DRAFT TEST_CHROMIUM TEST_WORKER TEST_ROUNDTRIP TEST_OLD_SESSION TEST_LOG_GRID TEST_PICKER_CAPTURE PYTHONOPTIMIZE
isolate() {
    setsid -w unshare -Urn bash -euc 'ip link set lo up; exec "$@"' test "$@"
}
voice_suite() (
    local tmp
    tmp=$(mktemp -d /tmp/voice-blood-XXXXXXXX)
    trap 'find "$tmp" -depth -delete' EXIT
    export PASTOR_VOICE_TEST_DIR="$tmp"
    tests/build_voice.sh
    isolate python3 -B tests/voice.py
    isolate python3 -B tests/voice.py wk
    isolate python3 -B tests/voice.py cr
)
run_suite() {
    local suite="$1" engine size
    printf '\n[%s]\n' "$suite"
    case "$suite" in
        unit)
            ./build.sh all check
            ./build.sh all lint
            ./build.sh all test ;;
        host)
            for test in host end_to_end passkey https; do
                isolate python3 -B tests/"$test".py
            done ;;
        mobile)
            for engine in wk cr; do
                for size in 320 390; do
                    isolate python3 -B tests/browser.py "$engine" full "$size"
                done
                for test in pair long review switch many groups; do
                    isolate python3 -B tests/browser.py "$engine" "$test" 390
                done
            done ;;
        native)
            for engine in webkit chromium; do
                for size in 390 1100; do
                    isolate node tests/surface.mjs "$engine" "$size"
                done
            done
            isolate python3 -B tests/desktop.py --picker
            isolate python3 -B tests/installation.py ;;
        opencode)
            isolate env TEST_PRESET=1 python3 -B tests/opencode.py
            isolate python3 -B tests/opencode.py
            isolate env OC_HOST_DRAFT=1 TEST_CHROMIUM=1 python3 -B tests/opencode.py
            isolate env TEST_WORKER=1 python3 -B tests/opencode.py
            isolate env TEST_WORKER=1 TEST_CHROMIUM=1 python3 -B tests/opencode.py
            isolate env TEST_WORKER=1 TEST_ROUNDTRIP=1 python3 -B tests/opencode.py
            isolate env TEST_WORKER=1 TEST_ROUNDTRIP=1 TEST_CHROMIUM=1 python3 -B tests/opencode.py ;;
        voice) voice_suite ;;
        compare)
            : "${PASTOR_PREVIOUS_WEB:?set the path to the offline copy of the previous app}"
            isolate node tests/compare.mjs >.build/results/compare.json ;;
        upgrade)
            : "${PASTOR_PREVIOUS_WEB:?set the path to the offline copy of the previous app}"
            for engine in wk cr; do
                isolate env TEST_OLD_SESSION=1 python3 -B tests/browser.py "$engine" transition 390
            done ;;
        all)
            for part in unit host mobile native opencode voice; do run_suite "$part"; done ;;
        *) echo 'Usage: scripts/test.sh [unit|host|mobile|native|voice|opencode|upgrade|compare|all] ...' >&2; return 2 ;;
    esac
}
if [[ $# == 0 ]]; then set -- all; fi
for target in "$@"; do run_suite "$target"; done

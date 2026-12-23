#!/usr/bin/env bash
# Keep the locked SDK unchanged. Supply OS services at its window lifecycle
# boundaries and use a stylesheet file instead of runtime inline CSS.
set -euo pipefail
sdk=$1
out=$2
here=$(dirname -- "$0")
install -m 0644 "$sdk"/{abi.js,editor.js,trap.js} "$out/"
grep -Fq 'get dead() { return dead }' "$sdk/window.js"
grep -Fq 'sync(frame, type === ev.down)' "$sdk/host.js"
grep -Fq 'lastInterleaved = !!draw(frame' "$sdk/host.js"
grep -Fq 'teardown.announce = announcer.announce' "$sdk/host.js"
sed '/get dead() { return dead }/a\    connect(bind) { return bind(e, handle) },
' "$sdk/window.js" > "$out/window.js"
sed -e '1iimport { mount, unavailable } from "./platform.js"\nimport { paintStrokes } from "./render.js"
' -e '/^function fail(err) {/a\  unavailable()
' -e '/if (b.ariaLabel !== c.name)/c\        const name = c.name || (input ? "" : c.value)\n        if (b.ariaLabel !== name) b.ariaLabel = name\n        if (input && b.placeholder !== name) b.placeholder = name
' -e 's/c.value !== c.name/c.value !== name/' -e '/^  let ui$/a\  let bridge
' -e '/lastInterleaved = !!draw(frame/a\    paintStrokes(frame, ink, overlayInk, scale)
' -e '/sync(frame, type === ev.down)/a\      bridge?.flush()
' -e '/teardown.announce = announcer.announce/a\    bridge = ui.connect((abi, id) => mount(abi, id, surface, send, readPoint, dispatchScroll, releasePointer))\n    cleanups.push(bridge.dispose)
' "$sdk/host.js" > "$out/host.js"
grep -Fq 'ink.fillText(text,' "$sdk/render.js"
sed '/^  return runs$/i\  joinAdjacentRuns(runs)
 /ink.fillText(text,/c\    paintOutline(ink, r, scale)
' "$sdk/render.js" > "$out/render.js"
cat "$here/strokes.js" >> "$out/render.js"
sed -n '/^const HOST_STYLE_CSS = `/,/^}`$/ {s/^const HOST_STYLE_CSS = `//;s/^}`$/}/;p;}' "$sdk/host.js" > "$out/surface.css"
grep -Fq '#surface' "$out/surface.css"
cat "$here/surface.css" >> "$out/surface.css"

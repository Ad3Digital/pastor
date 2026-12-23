
// The SDK publishes StrokeInst through ui.web but its JS renderer currently
// paints only quads and text. Project the static canvas strokes into the same
// two label layers using the GPU clip table and linear premultiplied inks.
export function paintStrokes(frame, base, overlay, scale) {
  const { strokes, strokeCount, clips, clipCount } = frame
  if (!strokeCount) return
  const bytes = new DataView(strokes.buffer, strokes.byteOffset, strokes.byteLength)
  const half = p => decodeHalf(bytes.getUint16(p, true))
  const f = p => bytes.getFloat32(p, true)
  const u = p => bytes.getUint32(p, true)
  for (let i = 0; i < strokeCount; i++) {
    const p = i * STRIDE.stroke
    const flags = u(p + 56), kind = u(p + 60)
    const ink = flags & QUAD_OVERLAY ? overlay : base
    const alpha = half(p + 46)
    const width = 2 * f(p + 24)
    if (!(alpha > 0 && width > 0)) continue
    const channel = k => linToSrgbByte(half(p + k) / alpha)
    ink.save()
    try {
      ink.setTransform(scale, 0, 0, scale, 0, 0)
      const slot = u(p + 48)
      if (slot !== NO_CLIP) {
        const { rect, radii } = readClipSlot(clips, clipCount, slot)
        clip(ink, rect, radii)
      }
      ink.strokeStyle = `rgba(${channel(40)},${channel(42)},${channel(44)},${alpha})`
      ink.lineWidth = width
      ink.lineCap = flags & 1 ? 'round' : 'butt'
      ink.beginPath()
      const x = f(p), y = f(p + 4), cx = f(p + 8), cy = f(p + 12)
      const x1 = f(p + 16), y1 = f(p + 20)
      if (kind === 2) {
        if (x1 > 0) ink.arc(x, y, x1, cx, cy, cy < cx)
      } else {
        ink.moveTo(x, y)
        if (kind === 1) ink.quadraticCurveTo(cx, cy, x1, y1)
        else ink.lineTo(x1, y1)
      }
      ink.stroke()
    } finally { ink.restore() }
  }
}

// The SDK fits text with a fixed scalar advance. For touching inline runs
// only, use the canvas advance for each subsequent run, including spaces.
// Separate controls, content clips and multi-line paragraphs keep their boxes.
export function joinAdjacentRuns(runs) {
  for (let i = 1; i < runs.length; ++i) {
    const a = runs[i-1], b = runs[i]
    if (a.align || b.align || a.overlay !== b.overlay || a.band !== b.band ||
        a.size !== b.size || a.h > a.size * 1.4 || Math.abs(a.h-b.h) > .5 ||
        Math.abs(a.y-b.y) > .5 || Math.abs(a.x+a.w-b.x) > .75 ||
        !a.bounds.every((n,j)=>n===b.bounds[j])) continue
    a.measure = true
    b.previous = a
  }
}

// ui.OutlineText counts 7 units per scalar and 16 per line at 13pt. The SDK
// emits one TextRun per multiline block, while fillText only paints one line.
// Use the same word boundaries for the projected lines and skip clipped rows.
export function paintOutline(ink, r, scale) {
  const { text, x, y, w, h, size, align, bounds } = r
  const left = x + (align & 3) * w / 2
  const lineHeight = size * 16 / 13
  const max = Math.max(1, Math.round(h / lineHeight))
  if (max <= 1) {
    const start = r.previous?.advance ?? left
    ink.fillText(text, start, Math.round((y + h / 2) * scale) / scale, w)
    if (r.measure) r.advance = start + Math.min(w,ink.measureText(text).width)
    return
  }
  const fit = Math.max(1, Math.floor(w * 13 / (7 * size) + 0.0001))
  const clipped = bounds && bounds[3] > 0
  let row = 0
  function drawLine(line) {
    const top = y + row++ * lineHeight
    if (!line || (clipped && (top + lineHeight <= bounds[1] || top >= bounds[1] + bounds[3]))) return
    ink.fillText(line, left, Math.round((top + lineHeight / 2) * scale) / scale, w)
  }
  for (const paragraph of text.split('\n')) {
    const chars = Array.from(paragraph)
    let p = 0
    while (p + fit < chars.length) {
      let cut = p + fit
      while (cut > p && chars[cut] !== ' ') cut--
      if (cut === p) cut = p + fit
      drawLine(chars.slice(p, cut).join(''))
      p = cut + (chars[cut] === ' ' ? 1 : 0)
    }
    drawLine(chars.slice(p).join(''))
  }
}

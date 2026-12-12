// hc 0.1.23 ignores terminal.read's format but writes its already rendered rows in the first
// paint of 'attach --observe'. Only borrow SGR from that paint. The text, including line breaks,
// always has to agree with terminal.read. Never forward a live byte stream or emulate a terminal.
const ESC = "\u001b";
const HOME = ESC + "[H";
const CLEAR = ESC + "[2J";
const TABS = ESC + "[3g";
const ALT = ESC + "[?1049h";
const CURSOR = new RegExp(ESC + "\\[\\d+;\\d+H" + ESC + "\\[0m", "u");
const SGR = new RegExp(ESC + "\\[[\\d:;]*m", "gu");
const RUN = new RegExp("[^" + ESC + "]+|" + SGR.source, "gu");

export interface FirstPaint {
  readonly alternate: boolean;
  readonly rows: string[];
}

/** hc sends optional history, resets the tab stops, homes, prints rows, then restores the cursor. */
export function firstPaint(raw: string): FirstPaint | null {
  const alt = raw.indexOf(ALT);
  const tabs = raw.indexOf(TABS, Math.max(alt, 0));
  if (tabs < 0) return null;
  const start = raw.indexOf(HOME, tabs);
  if (start < 0) return null;
  const screen = raw.slice(start + HOME.length);
  const end = CURSOR.exec(screen);
  if (!end) return null;
  // The main screen can sit behind a full-screen app. In that case use ONLY the alternate screen.
  const clear = raw.indexOf(CLEAR);
  const second = raw.indexOf(HOME + CLEAR, clear + CLEAR.length);
  const history = alt < 0 && clear >= 0 && second > clear && second < tabs
    ? raw.slice(clear + CLEAR.length, second).replace(/[\r\n]+$/u, "") + "\n"
    : "";
  const rows = (history + screen.slice(0, end.index)).replaceAll("\r\n", "\n").split("\n");
  return { alternate: alt >= 0, rows };
}

/** Walk from the bottom. hc can join soft wraps and trim right padding in the text read. */
export function withPaint(text: string, paint: FirstPaint): string {
  if (text.includes(ESC) || text === "") return text;
  const lines = text.split("\n");
  let row = paint.rows.length;
  // With no history or joined wraps the screen coordinates correspond one-to-one.
  // A spinner can change between these reads. Keep that row fresh and unstyled while
  // keeping the colours on the rows whose text still agrees.
  const aligned = paint.alternate && row === lines.length;
  nextLine:
  for (let i = lines.length - 1; i >= 0 && row > 0; i--) {
    const expected = lines[i]!;
    let remaining = expected.length;
    const parts: string[] = [];
    do {
      const styled = paint.rows[--row]!;
      const plain = styled.replace(SGR, "");
      // No cursor motion, links, titles, clipboard controls or bytes from a subsequent repaint.
      if (plain.includes(ESC)) return text;
      const visible = parts.length === 0 ? plain.trimEnd() : plain;
      if (aligned && visible !== expected) continue nextLine;
      if (!expected.endsWith(visible, remaining)) return text;
      remaining -= visible.length;
      // Right padding can carry a background and resets. Drop it without dropping the resets.
      let keep = visible.length;
      parts.push(plain === visible ? styled : styled.replace(RUN, (part) => {
        if (part.startsWith(ESC)) return part;
        const kept = part.slice(0, keep);
        keep -= kept.length;
        return kept;
      }));
    } while (remaining > 0 && row > 0);
    if (remaining > 0) break; // A soft wrap can start above the requested history.
    lines[i] = parts.toReversed().join("");
  }
  return lines.join("\n");
}

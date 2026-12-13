// Codex 0.177 renders pending steers and ordinary queued follow-ups above the composer.
// A hint alone, an old transcript line, and a question without an edit binding are not actions.
import { lineText, type StyledLine } from "../../blocks";
import { composerPrompt, extractInputDraft, locateComposer } from "./chrome";

export interface CodexQueue {
  kind: "pending" | "followup" | "deferred";
  items: string[];
  // These are the only actions this grammar can propose. Terminal text never supplies a key.
  action?: "Escape" | "shift+Left" | "alt+Up";
  binding: string;
}

const PENDING = "• Messages to be submitted after next tool call";
const INTERRUPT = PENDING + " (press esc to interrupt and send immediately)";
const FOLLOWUP = "• Queued follow-up inputs";
const DEFERRED = "• Messages to be submitted at end of turn";
const EDIT = /^ {4}(shift\s*\+\s*(?:←|left)|alt\s*\+\s*(?:↑|up)) edit last queued message$/iu;

function parseSection(rows: string[]): Omit<CodexQueue, "binding"> | null {
  let i = 0;
  let header = rows[i++]!;
  while (i < rows.length && /^ {2}[^ ↳]/u.test(rows[i]!)) header += " " + rows[i++]!.trim();
  const kind = header === FOLLOWUP ? "followup"
    : header === PENDING || header === INTERRUPT ? "pending"
    : header === DEFERRED ? "deferred" : null;
  if (!kind) return null;
  const items: string[] = [];
  while (i < rows.length && rows[i]!.startsWith("  ↳ ")) {
    let text = rows[i++]!.slice(4).trim();
    while (i < rows.length && rows[i]!.startsWith("    ") && !EDIT.test(rows[i]!)) {
      if (rows[i]!.endsWith(" edit last queued message")) return null;
      text += " " + rows[i++]!.trim();
    }
    if (!text) return null;
    items.push(text);
  }
  if (!items.length) return null;
  let action: CodexQueue["action"];
  if (header === INTERRUPT) action = "Escape";
  if (kind === "followup" && i === rows.length - 1 && EDIT.test(rows[i]!)) {
    const hint = rows[i++]!;
    if (!items.at(-1)?.endsWith("…")) action = hint.toLowerCase().includes("shift") ? "shift+Left" : "alt+Up";
  }
  if (i !== rows.length) return null;
  return { kind, action, items };
}

// Codex can show both a steer waiting for a tool AND a separate follow-up. Escape delivers only
// the first group. Bind all groups so a change in either cancels the action shown on the phone.
export function codexQueues(lines: StyledLine[]): CodexQueue[] {
  const box = locateComposer(lines);
  if (!box) return [];
  const start = Math.max(0, box.top - 60);
  const rows = lines.slice(start, box.top).map((s) => lineText(s).trimEnd());
  const groups: Omit<CodexQueue, "binding">[] = [];
  let first = rows.length;
  let painted = true;
  while (groups.length < 3) {
    let end = first;
    while (end && !rows[end - 1]) end--;
    let i = end - 1;
    while (i >= 0 && !rows[i]?.startsWith("• ")) i--;
    if (i < 0) break;
    const section = parseSection(rows.slice(i, end));
    if (!section) break;
    if (groups.some((item) => item.kind === section.kind)) return [];
    painted &&= !!lines[start + i]?.segments.some((s) => s.dim && s.text.includes("•"));
    groups.unshift(section);
    first = i;
  }
  if (!groups.length) return [];
  let preceding = first - 1;
  while (preceding >= 0 && !rows[preceding]) preceding--;
  const working = /^• .+\besc to interrupt\b/iu.test(rows[preceding] ?? "");
  const binding = lines.slice(start + first, box.statusRow).map(lineText).join("\n");
  const safe = (working || painted) && binding.length <= 32_768 && composerPrompt(lines) !== null &&
    extractInputDraft(lines) === null;
  return groups.map(({ kind, items, action }) => ({ kind, items, binding, action: safe ? action : undefined }));
}

export function codexQueue(lines: StyledLine[]): CodexQueue | null {
  const groups = codexQueues(lines);
  return groups.find((group) => group.kind === "pending") ?? groups.find((group) => group.action) ?? groups[0] ?? null;
}

import { fetchChat, fetchPane } from "./api";
import { parseAnsi } from "./ansi";
import { splitLines, type StyledLine } from "./blocks";
import { sendBoundKeys } from "./dialog-guard";
import { adapterFor } from "./harness";
import { inputFrame } from "./harness/claude/chrome";
import { dropClosingRule } from "./harness/claude/closing-rule";
import { composerPrompt, composerReady, extractInputDraft } from "./harness/codex/chrome";
import { codexQueue, codexQueues, type CodexQueue } from "./harness/codex/queue";
import { defaultSleep, type Sleep } from "./harness/guard";
import { echoes, journalReceipt } from "./reply-receipt";
import { isLive } from "./liveness";
import type { Scope } from "./scope";

export type QueueResult = "sent" | "changed" | "unconfirmed" | "failed";
interface Target {
  paneId: string;
  scope?: Scope;
  requestedLines?: number;
  canWrite: () => boolean;
  sleep?: Sleep;
}

const equal = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((item, i) => item === b[i]);
const clean = (s: string) => s.replace(/\s+/gu, " ").trim();
const live = (t: Target) => t.canWrite() && isLive(t.paneId, t.scope);
async function grid(target: Target) {
  const { text } = await fetchPane(target.paneId, target.requestedLines, target.scope);
  return splitLines(parseAnsi(text)).slice(-160);
}

async function press(target: Target, key: string, binding: string): Promise<QueueResult> {
  if (!binding || !live(target)) return "changed";
  const result = await sendBoundKeys(target, [key], binding);
  return result.status === "sent" ? "sent" : result.status === "changed" ? "changed" : "failed";
}

// An accepted key isn't an acknowledged message. Look for the new user line outside the box,
// or a matching, explicit interrupt offer. Never press Escape on a generic working spinner.
async function delivered(target: Target, before: StyledLine[], items: readonly string[], allowInterrupt: boolean): Promise<QueueResult> {
  const text = items.at(-1);
  if (!text) return "changed";
  for (const delay of [160, 280, 480, 680]) {
    await (target.sleep ?? defaultSleep)(delay);
    if (!live(target)) return "unconfirmed";
    const lines = await grid(target);
    const next = codexQueue(lines);
    if (allowInterrupt && next?.action === "Escape" && equal(next.items, items)) {
      const result = await press(target, "Escape", next.binding);
      if (result !== "sent") return result;
      allowInterrupt = false;
      continue;
    }
    if (next?.items.some((s) => clean(s) === clean(text))) continue;
    if (composerReady(lines) && extractInputDraft(lines) === null &&
        echoes(lines, "codex", text) > echoes(before, "codex", text)) return "sent";
  }
  return "unconfirmed";
}

export async function sendCodexQueue(target: Target, shown: CodexQueue): Promise<QueueResult> {
  if (!shown.action || !live(target)) return "changed";
  let acted = false;
  try {
    const before = await grid(target);
    const fresh = codexQueue(before);
    if (!fresh || fresh.action !== shown.action || fresh.binding !== shown.binding || !equal(fresh.items, shown.items)) return "changed";
    const result = await press(target, shown.action, fresh.binding);
    if (result !== "sent") return result;
    acted = true;
    if (shown.action === "Escape") return await delivered(target, before, fresh.items, false);

    // The TUI can only take the latest follow-up out of its queue. Wait for that very draft
    // and for the queue to shrink by one before submitting it. No text is ever retyped.
    const expected = fresh.items.at(-1);
    if (!expected) return "changed";
    for (const delay of [100, 170, 300, 480]) {
      await (target.sleep ?? defaultSleep)(delay);
      if (!live(target)) return "changed";
      const lines = await grid(target);
      const draft = extractInputDraft(lines);
      if (!draft) continue;
      const prompt = composerPrompt(lines);
      if (!prompt || clean(draft) !== clean(expected) ||
          !equal(codexQueues(lines).find((queue) => queue.kind === "followup")?.items ?? [], fresh.items.slice(0, -1))) return "changed";
      const submitted = await press(target, "Enter", prompt);
      if (submitted !== "sent") return submitted;
      return await delivered(target, lines, [expected], true);
    }
    return "unconfirmed";
  } catch {
    return acted ? "unconfirmed" : "failed";
  }
}

export async function sendClaudeQueue(target: Target, shown: readonly string[], gen: number): Promise<QueueResult> {
  if (!shown.length || !live(target)) return "changed";
  let acted = false;
  try {
    const read = async () => {
      const answer = await fetchChat(target.paneId, { limit: 4 }, target.scope);
      return answer.outcome === "body" && answer.body.available && answer.body.page === "live" &&
        answer.body.gen === gen ? answer.body : null;
    };
    const current = await read();
    if (!current || !equal(current.queued ?? [], shown) || !equal(current.sendQueuedNow ?? [], ["ctrl+Enter"])) return "changed";
    const lines = await grid(target);
    const adapter = adapterFor("claude");
    if (!live(target) || !adapter?.composerReady?.(lines) || adapter.overlayHoldsKeyboard?.(lines) ||
        adapter.extractInputDraft(lines) !== null) return "changed";
    const prompt = inputFrame(dropClosingRule(lines));
    if (!prompt) return "changed";
    const result = await press(target, "ctrl+Enter", prompt);
    if (result !== "sent") return result;
    acted = true;
    for (const delay of [200, 400, 750]) {
      await (target.sleep ?? defaultSleep)(delay);
      if (!live(target)) return "unconfirmed";
      const updated = await read();
      if (updated && !updated.queued?.length && shown.some((text) => journalReceipt(
        text, { ...current, queued: shown }, { ...updated, queued: [] }, updated.upserts,
      ) === "sent")) return "sent";
    }
    return "unconfirmed";
  } catch {
    return acted ? "unconfirmed" : "failed";
  }
}

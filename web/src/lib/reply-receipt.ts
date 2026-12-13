// A successful terminal RPC acknowledges a write, not acceptance by the agent. This layer is
// read-only. Under loss or delay the user keeps their text. There is no automatic resend.
import { fetchChat, fetchPane } from "./api";
import { parseAnsi } from "./ansi";
import { lineText, splitLines, type StyledLine } from "./blocks";
import { adapterFor } from "./harness";
import { stripChrome as stripClaude } from "./harness/claude/chrome";
import { dropClosingRule } from "./harness/claude/closing-rule";
import { locateComposer } from "./harness/codex/chrome";
import { codexQueues } from "./harness/codex/queue";
import { defaultSleep, type Sleep } from "./harness/guard";
import { isLive } from "./liveness";
import type { Scope } from "./scope";
import type { ChatEntry } from "./types";

export interface ReceiptCursor {
  gen: number;
  head: number;
  queued: readonly string[];
}

export interface ReceiptCheck {
  before: string;
  cursor?: ReceiptCursor;
  canWrite: () => boolean;
  submitExisting?: boolean;
  retryFrom?: string;
}

type Target = {
  paneId: string;
  text: string;
  agent?: string | null;
  requestedLines?: number;
  scope?: Scope;
  sleep?: Sleep;
};

export type Receipt = "sent" | "queued" | "draft" | "unknown";
export const sameDraft = (a: string | null, b: string) =>
  !!a && a.trim().replace(/\s+/gu, " ") === b.trim().replace(/\s+/gu, " ");
const compact = (s: string) => s.replace(/\s+/gu, "");
const tail = (s: string) => splitLines(parseAnsi(s)).slice(-160);

function previewMatches(preview: string, text: string) {
  if (sameDraft(preview, text)) return true;
  const prefix = compact(preview.replace(/…$/u, ""));
  return prefix.length >= 12 && (preview.endsWith("…") ? compact(text).startsWith(prefix) : compact(text) === prefix);
}

function occurrences(items: readonly string[], text: string) {
  return items.filter((item) => previewMatches(item, text)).length;
}

/** Only a newly echoed user row outside a recognised input frame counts. A changing spinner,
 * a previous identical question and a draft sitting in the prompt are not confirmations. */
export function echoes(lines: StyledLine[], agent: string | undefined | null, text: string): number {
  const rows = agent === "codex" ? lines.slice(0, locateComposer(lines)?.top ?? 0)
    : agent === "claude" ? stripClaude(dropClosingRule(lines)) : [];
  const first = agent === "codex" ? /^›\s+/u : /^\s*❯\s+/u;
  const wanted = compact(text);
  let count = 0;
  for (let i = 0; i < rows.length; i++) {
    const prompt = lineText(rows[i]!);
    if (!first.test(prompt)) continue;
    let body = compact(prompt.replace(first, ""));
    for (let j = i + 1; body.length < wanted.length && j < rows.length; j++) {
      const next = lineText(rows[j]!);
      if (!/^\s+\S/u.test(next)) break;
      body += compact(next);
    }
    if (body.length > 0 && body === wanted) count++;
  }
  return count;
}

const queued = (screen: StyledLine[]) => codexQueues(screen).flatMap((queue) => queue.items);

export function screenReceipt(target: Target, before: string, after: string, verifiedDraft: boolean): Receipt {
  const adapter = adapterFor(target.agent ?? undefined);
  const lines = tail(after);
  const previous = tail(before);
  const text = target.text;
  if (target.agent === "codex") {
    if (occurrences(queued(lines), text) > occurrences(queued(previous), text)) return "queued";
  }
  if (!adapter?.composerReady?.(lines) || adapter.overlayHoldsKeyboard?.(lines)) return "unknown";
  const current = adapter.extractInputDraft(lines);
  if (sameDraft(current, text)) return "draft";
  if (current !== null && adapter.draftCarriesSend?.(text, current, null)) return "unknown";
  if (before === after && !verifiedDraft) return "unknown";
  if (echoes(lines, target.agent, text) > echoes(previous, target.agent, text)) return "sent";
  if (verifiedDraft && current === null) return "sent";
  return "unknown";
}

export function journalReceipt(text: string, prior: ReceiptCursor, next: ReceiptCursor, entries: readonly ChatEntry[]): Receipt {
  if (prior.gen !== next.gen) return "unknown";
  if (occurrences(next.queued, text) > occurrences(prior.queued, text)) return "queued";
  for (const row of entries) {
    if (row.seq <= prior.head || row.role !== "user" || row.abandoned) continue;
    const content = row.parts.map((part) => part.kind === "text" ? part.text : "").join("\n");
    if (sameDraft(content, text)) return "sent";
  }
  return "unknown";
}

export async function readJournalReceipt(target: Target, cursor: ReceiptCursor): Promise<Receipt> {
  const answer = await fetchChat(target.paneId, { limit: 8 }, target.scope);
  if (answer.outcome === "body" && answer.body.available && answer.body.page === "live") {
    const body = answer.body;
    return journalReceipt(target.text, cursor, { ...body, queued: body.queued ?? [] }, body.upserts);
  }
  return "unknown";
}

export async function confirmReceipt(target: Target, check: ReceiptCheck, verifiedDraft: boolean): Promise<Receipt> {
  let last: Receipt = "unknown";
  let seenTyped = verifiedDraft;
  for (const delay of [verifiedDraft ? 0 : 120, 240, 420, 720]) {
    if (delay) await (target.sleep ?? defaultSleep)(delay);
    if (!isLive(target.paneId, target.scope) || !check.canWrite()) break;
    try {
      const after = await fetchPane(target.paneId, target.requestedLines, target.scope);
      last = screenReceipt(target, check.before, after.text, seenTyped);
      if (last === "queued") return last;
      if (last === "draft") seenTyped = true;
      // Claude paints a queued line like an accepted question. Its journal distinguishes them.
      if (last === "sent" && (!check.cursor || target.agent !== "claude")) return last;
    } catch {
      // Bounded retries of reads only. The previous write may already have succeeded.
    }
    if (check.cursor && (delay === 240 || delay === 720 || last === "sent")) {
      try {
        const receipt = await readJournalReceipt(target, check.cursor);
        if (receipt === "queued" || receipt === "sent") return receipt;
      } catch {
        // A journal can be temporarily missing while its file is being rotated.
      }
    }
  }
  return last === "sent" && target.agent === "claude" && check.cursor ? "unknown" : last;
}

// Output speed and account limits are different measurements. A context percentage, a cache
// hit and a running total of input tokens can never stand in for one of them.
import type { JsonObject, JsonValue } from "./json.ts";
import { asRecord, asText, tokenCount } from "./journal/cache-probe.ts";
import { redactText } from "./redact.ts";

export interface Allowance {
  remaining: number;
  observedAt: number;
  resetsAt?: number;
  stale?: boolean;
}

export interface OutputRate {
  tps: number;
  at: number;
  basis: "reported" | "interval" | "estimated";
}

export interface AgentUsage {
  fiveHour?: Allowance;
  week?: Allowance;
  rate?: OutputRate;
}

export interface JournalReading extends AgentUsage {
  title?: string;
  // If the session reported only one window, the other one is unknown. Never splice a second
  // account's limits into a session's report, including a monthly-only plan.
  hasOwnLimits?: boolean;
}

/** A clipped tail may contain only tool output. Keep the last observation, with its original
 * time, until a new report replaces the complete set of windows for this account. */
export function mergeReading(before?: JournalReading, next?: JournalReading): JournalReading | undefined {
  if (!before || !next) return next ?? before;
  const result = { ...before, ...next };
  if (next.hasOwnLimits) {
    result.fiveHour = next.fiveHour;
    result.week = next.week;
  }
  return result;
}

export function sessionTitle(value: JsonValue | undefined): string | undefined {
  const raw = asText(value);
  if (!raw) return undefined;
  const name = raw.slice(0, 512).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, " ").replace(/\s+/gu, " ").trim();
  if (!name) return undefined;
  return Array.from(redactText(name)).slice(0, 120).join("");
}

export function timeMs(value: JsonValue | undefined): number | undefined {
  const date = asText(value);
  const n = date ? Date.parse(date) : tokenCount(value);
  if (!n || !Number.isFinite(n) || n < 0) return undefined;
  const ms = n < 10_000_000_000 ? n * 1000 : n;
  return ms <= 8.64e15 ? ms : undefined;
}

function allowance(used: number | undefined, at: number, reset: JsonValue | undefined): Allowance | undefined {
  if (used === undefined || used < 0 || used > 100) return undefined;
  const resetsAt = timeMs(reset);
  const result: Allowance = { remaining: Math.round((100 - used) * 10) / 10, observedAt: at };
  if (resetsAt !== undefined) result.resetsAt = resetsAt;
  return result;
}

export function codexLimits(limits: JsonObject, at: number): JournalReading | undefined {
  // Primary can be weekly or even monthly. Match duration, never the position in this object.
  if (limits.limit_id != null && limits.limit_id !== "codex") return undefined;
  const out: JournalReading = {};
  for (const raw of [limits.primary, limits.secondary]) {
    const window = asRecord(raw);
    if (window === null) continue;
    const value = allowance(tokenCount(window.used_percent), at, window.resets_at);
    if (!value) continue;
    out.hasOwnLimits = true;
    if (window.window_minutes === 300) out.fiveHour = value;
    if (window.window_minutes === 10080) out.week = value;
  }
  return out.hasOwnLimits ? out : undefined;
}

// Optional local account data. These are display records, never credentials. Omarchy writes
// fractions and ISO reset dates. Ignore model-specific limits and any other fields in the file.
export function localLimits(data: JsonObject): AgentUsage {
  const at = timeMs(data.limitsFetchedAt) ?? timeMs(data.updatedAt);
  if (!at || data.ready !== true || !Array.isArray(data.limits)) return {};
  const result: AgentUsage = {};
  for (const raw of data.limits) {
    const row = asRecord(raw);
    const fraction = tokenCount(row?.percent);
    if (!row || fraction === undefined) continue;
    const label = asText(row.label)?.trim() ?? "";
    const cap = allowance(fraction * 100, at, row.resetsAt);
    if (!cap) continue;
    if (data.limitsStale === true) cap.stale = true;
    if (/^(?:Session \(5-hour\)|5h(?: window)?)$/i.test(label)) result.fiveHour = cap;
    if (/^(?:Weekly(?: \(7-day\))?|7d|168h window)$/i.test(label)) result.week = cap;
  }
  return result;
}

export function outputRate(tokens: number | undefined, elapsed: number, at: number, basis: OutputRate["basis"]): OutputRate | undefined {
  if (tokens === undefined || tokens <= 0 || !Number.isFinite(elapsed) || elapsed < 100 || elapsed > 300_000) return undefined;
  const speed = tokens * 1000 / elapsed;
  if (!Number.isFinite(speed) || speed < 0.05 || speed > 100_000) return undefined;
  return { tps: Math.round(speed * 10) / 10, at, basis };
}

/** Take only structured metadata from an already contained JSONL tail. Text in an assistant's
 * answer must never be parsed as a window, a title or an output counter. */
export function journalReading(agent: string, lines: readonly string[]): JournalReading {
  const out: JournalReading = {};
  let previous: number | undefined;
  let total: number | undefined;
  let messageId: string | undefined;
  let messageStart: number | undefined;
  for (const line of lines) {
    if (!line) continue;
    let row: JsonObject | null;
    try {
      // SAFETY: JSON.parse produces a JSON value, and asRecord checks its shape.
      row = asRecord(JSON.parse(line) as JsonValue);
    } catch {
      continue;
    }
    if (!row) continue;
    if ((agent === "claude" && (row.type === "custom-title" || row.type === "ai-title")) ||
      (agent === "pi" && row.type === "session_info")) {
      const name = sessionTitle(row.customTitle ?? row.aiTitle ?? row.name);
      if (name) out.title = name;
    }
    const at = timeMs(row.timestamp ?? row.ts);
    if (at === undefined) continue;
    if (agent === "codex") {
      const event = asRecord(row.payload);
      if (row.type === "token_usage_record" && event) {
        // Codex can emit token_count only *after* an external tool returns. Prefer the end of
        // generation recorded before the tool ran and skip its later repeated cumulative count.
        const next = tokenCount(asRecord(event.thread_token_usage)?.output_tokens);
        if (next === undefined || next !== total) {
          const count = tokenCount(asRecord(event.usage)?.output_tokens);
          if (previous !== undefined) {
            const rate = outputRate(count, at - previous, at, "interval");
            if (rate) out.rate = rate;
          }
          total = next;
          previous = at;
        }
        continue;
      }
      if (row.type === "response_item" && event?.type === "message" && event.role === "user") previous = at;
      if (row.type !== "event_msg" || !event) continue;
      if (event.type === "task_started" || event.type === "user_message") previous = at;
      if (event.type !== "token_count") continue;
      const limits = asRecord(event.rate_limits);
      const report = limits && codexLimits(limits, at);
      if (report) {
        out.hasOwnLimits = true;
        out.week = report.week;
        out.fiveHour = report.fiveHour;
      }
      const info = asRecord(event.info);
      const next = tokenCount(asRecord(info?.total_token_usage)?.output_tokens);
      const last = tokenCount(asRecord(info?.last_token_usage)?.output_tokens);
      // Repeated rate-limit notifications carry the previous usage unchanged.
      if (next !== undefined && next === total) {
        // The next generation may start only now, after a tool returned.
        previous = at;
        continue;
      }
      const count = next !== undefined && total !== undefined && next > total ? next - total : last;
      if (previous !== undefined && count !== undefined) {
        const rate = outputRate(count, at - previous, at, "interval");
        if (rate) out.rate = rate;
      }
      if (count !== undefined || next !== undefined) previous = at;
      if (next !== undefined) total = next;
      continue;
    }

    const message = asRecord(row.message) ?? row;
    const role = message.role ?? row.type;
    if (role === "user" || role === "toolResult" || role === "tool") {
      previous = at;
      messageId = undefined;
      continue;
    }
    if (role !== "assistant" || row.isSidechain === true) continue;
    const usage = asRecord(message.usage) ?? asRecord(message.tokens);
    const id = asText(message.id);
    if (id === undefined || id !== messageId) messageStart = previous;
    messageId = id;
    const count = tokenCount(usage?.output_tokens ?? usage?.outputTokens ?? usage?.output);
    const duration = tokenCount(message.durationMs ?? message.duration_ms ?? row.durationMs);
    const elapsed = duration ?? (messageStart === undefined ? 0 : at - messageStart);
    const measured = outputRate(count, elapsed, at, duration === undefined ? "interval" : "reported");
    if (measured) out.rate = measured;
    previous = at;
  }
  return out;
}

// A terminal without usage events can still print a rate. Otherwise estimate from a growing
// response only. Ignore redraws, spinner changes, scrolling, deletions and prompt text.
export interface ScreenSample { at: number; text: string }

interface GridReading { sample: ScreenSample; rate?: OutputRate; limits?: AgentUsage }

// Only recognise Codex's actual status fields under its prompt. A quoted percentage, a token
// context meter and the words "weekly" or "5h" in an assistant answer carry no account data.
function statusLimits(rows: string[], at: number): AgentUsage | undefined {
  const tail = rows.slice(-10);
  const row = tail.findLastIndex((line) => /^ {2}\S.+ · Context \d{1,3}% (?:left|used)(?: · |$)/iu.test(line.trimEnd()));
  if (row < 1 || tail.slice(row + 1).some((line) => line.trim() && !/^ {2,}.+(?:shortcuts|to queue|to view)/iu.test(line))) return;
  const above = tail.slice(0, row);
  const prompt = above.findLastIndex((line) => /^›(?: |$)/u.test(line));
  if (prompt < 0 || above.slice(prompt + 1).some((line) => !/^(?:\s*|─{8,}\s*)$/u.test(line))) return;
  const result: AgentUsage = {};
  for (const part of tail[row]!.trim().split(" · ")) {
    const match = /^(5h|weekly) (\d{1,3})% left$/iu.exec(part);
    if (!match || Number(match[2]) > 100) continue;
    result[match[1]!.toLowerCase() === "5h" ? "fiveHour" : "week"] = { remaining: Number(match[2]), observedAt: at };
  }
  return result.week || result.fiveHour ? result : undefined;
}

const SPEED = /(?:^|[·|⚡])\s*(\d{1,5}(?:[.,]\d{1,2})?)\s*(?:tok(?:en)?s?|t)\/s(?:ec)?(?=\s*(?:[·|)]|$))/iu;
const PROMPT = /^\s*[❯›>⏵]/u;
const FRAME = /^\s*[─━│╰╭]/u;

export function screenReading(raw: string, at: number, previous?: ScreenSample): GridReading {
  const rows = raw.slice(-8192).trimEnd().split(/\r?\n/u);
  const limits = statusLimits(rows, at);
  const published = rows.slice(-5).filter((line) => !PROMPT.test(line)).map((line) => SPEED.exec(line)).findLast(Boolean);
  const prompt = rows.findLastIndex((line, i) => PROMPT.test(line) && FRAME.test(rows[i - 1] ?? ""));
  const body = prompt >= 0 && rows.length - prompt < 12 && rows.slice(prompt + 1).some((line) => FRAME.test(line))
    ? rows.slice(0, prompt - 1) : rows;
  const text = body.filter((line) => !PROMPT.test(line) && !FRAME.test(line) && !SPEED.test(line) &&
    !/^\s*(?:[↳⠁-⣿]|(?:• )?(?:working|thinking|generating|queued follow-up inputs|messages to be submitted)\b)/iu.test(line) &&
    !/\b(?:context (?:\d+% )?(?:left|used)|to interrupt|to queue|for shortcuts|edit last queued message)\b/iu.test(line))
    .map((line) => line.trim()).filter(Boolean).join(" ").slice(-4096);
  const sample = { text: text.slice(-96), at };
  const result: GridReading = { sample };
  if (limits) result.limits = limits;
  if (published?.[1]) {
    const rate = outputRate(Number(published[1].replace(",", ".")), 1000, at, "reported");
    if (rate) return { ...result, rate };
  }
  if (!previous || !previous.text) return result;
  if (sample.text === previous.text) return { ...result, sample: previous };
  const tail = previous.text;
  const pos = text.lastIndexOf(tail);
  if (pos < 0 || (pos > 0 && tail.length < 24)) return result;
  const delta = text.slice(pos + tail.length).trim();
  if (delta.length < 8 || !/\p{L}/u.test(delta)) return result;
  const count = Array.from(delta).length / 4;
  return { ...result, rate: outputRate(count, at - previous.at, at, "estimated") };
}

// Decorate snapshots from memory. The existing cache probe already owns the expensive part
// (reading transcript tails and SQLite rows). All additional reads here are bounded and optional.
import { Database } from "bun:sqlite";
import { lstat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
  type AgentUsage, type Allowance, type JournalReading, type OutputRate, type ScreenSample,
  localLimits, outputRate, screenReading, sessionTitle, timeMs,
} from "./agent-usage.ts";
import { asRecord, asText } from "./journal/cache-probe.ts";
import { isCodexSessionId } from "./journal/codex.ts";
import { containedRealpath, tailBytes } from "./journal/files.ts";
import type { ChatWindowBody } from "./journal/live.ts";
import type { JournalRoots } from "./journal/registry.ts";
import type { JournalAdapter } from "./journal/types.ts";
import type { JsonValue } from "./json.ts";
import { ATTENTION_WINDOW_MS } from "./state-engine.ts";
import type { AgentView } from "./types.ts";

type Screen = (paneId: string) => Promise<string | null>;
interface ActivePane {
  identity: string;
  title?: string;
  lastIndex?: number;
  lastScreen?: number;
  skipScreenUntil?: number;
  sample?: ScreenSample;
  screenLimits?: AgentUsage;
  rate?: OutputRate;
  chat?: { gen: number; rev: number; seq: number; at: number };
  messageRate?: OutputRate;
}
interface Session {
  panes: Map<string, ActivePane>;
  viewed?: number;
  busy?: boolean;
}

interface Index {
  size: number;
  mtimeMs: number;
  names: Map<string, string>;
}

function identity(pane: AgentView): string {
  return JSON.stringify([pane.agent, pane.agentSession?.kind, pane.agentSession?.value, pane.cwd]);
}

function parse(line: string) {
  try {
    // SAFETY: JSON.parse returns a JSON value, asRecord narrows to plain objects.
    return asRecord(JSON.parse(line) as JsonValue);
  } catch {
    return null;
  }
}

function active(limit: Allowance | undefined, now: number, hours: number): Allowance | undefined {
  if (!limit || limit.observedAt > now + 60_000 || (limit.resetsAt ?? limit.observedAt + hours * 3600_000) <= now) return undefined;
  return now - limit.observedAt > 15 * 60_000 ? { ...limit, stale: true } : limit;
}

function newestRate(at: number, journal?: OutputRate, grid?: OutputRate): OutputRate | undefined {
  const valid = (r?: OutputRate) => r && r.at <= at + 60_000 && at - r.at <= 24 * 3600_000 ? r : undefined;
  const measured = valid(journal);
  const screen = valid(grid);
  if (!measured || !screen) return measured ?? screen;
  // Let the actual token counts replace an interim approximation from the same generation.
  return screen.at > measured.at + (screen.basis === "estimated" ? 8000 : 0) ? screen : measured;
}

export class UsageTracker {
  private readonly sessions = new Map<string, Session>();
  private readonly indexes = new Map<string, Index>();
  private readonly accounts = new Map<string, AgentUsage>();
  private accountCheck = -Infinity;

  constructor(
    private readonly journals: Record<string, JournalAdapter> | null,
    private readonly roots: JournalRoots,
    private readonly now: () => number = Date.now,
    private readonly home = homedir(),
    private readonly usageDir = join(process.env.XDG_STATE_HOME || join(home, ".local", "state"), "omarchy", "agents", "usage"),
  ) {}

  private session(name: string): Session {
    const existing = this.sessions.get(name);
    if (existing) return existing;
    const state = { panes: new Map<string, ActivePane>() };
    this.sessions.set(name, state);
    return state;
  }

  retain(names: readonly string[]): void {
    for (const name of this.sessions.keys()) if (!names.includes(name)) this.sessions.delete(name);
  }

  /** Only a browser reading these panes counts. Periodic crew snapshots are passive. */
  noteView(name: string): void {
    this.session(name).viewed = this.now();
  }

  /** Synchronous, including on the first request. No transcript reference or raw screen escapes. */
  decorate(name: string, pane: AgentView, reading?: JournalReading): AgentView {
    if (pane.kind === "shell" || pane.agent === "shell" || pane.sessionAgent && pane.sessionAgent !== pane.agent) return pane;
    const state = this.session(name);
    const now = this.now();
    const candidate = state.panes.get(pane.paneId);
    const entry = candidate?.identity === identity(pane) ? candidate : undefined;
    const given = pane.sessionName?.trim();
    const title = given && given.toLowerCase() !== pane.agent.toLowerCase() ? given : entry?.title || reading?.title;
    const account = this.accounts.get(pane.agent);
    const limits = reading?.hasOwnLimits ? reading
      : account?.week || account?.fiveHour ? account : entry?.screenLimits;
    const fiveHour = active(limits?.fiveHour, now, 5);
    const week = active(limits?.week, now, 168);
    if (entry && reading?.rate && reading.rate.at <= now) entry.skipScreenUntil = reading.rate.at + 8000;
    const fallback = entry?.messageRate && entry.messageRate.at > (entry.rate?.at ?? 0)
      ? entry.messageRate : entry?.rate;
    const rate = newestRate(now, reading?.rate, fallback);
    if (!fiveHour && !week && !rate && title === pane.sessionName) return pane;
    const result = { ...pane };
    if (title) result.sessionName = title;
    if (fiveHour || week || rate) {
      const usage: AgentUsage = {};
      if (fiveHour) usage.fiveHour = fiveHour;
      if (week) usage.week = week;
      if (rate) usage.rate = rate;
      result.usage = usage;
    }
    return result;
  }

  private forPane(name: string, pane: AgentView) {
    const state = this.session(name);
    const id = identity(pane);
    let entry = state.panes.get(pane.paneId);
    if (entry?.identity !== id) {
      entry = { identity: id };
      state.panes.set(pane.paneId, entry);
    }
    return entry;
  }

  /** Share reads the phone already asked for. Retain only a short suffix and an observation time. */
  observeScreen(name: string, pane: AgentView, raw: string): void {
    if (pane.kind === "shell" || pane.agent === "shell") return;
    const entry = this.forPane(name, pane);
    const now = this.now();
    if (entry.lastScreen !== undefined && now - entry.lastScreen < 500) return;
    entry.lastScreen = now;
    const running = pane.status === "working" || pane.status === "unknown";
    const { sample, rate, limits } = screenReading(raw, now, running ? entry.sample : undefined);
    if (pane.agent === "codex" && limits) {
      // Repainting the same values does not prove the provider refreshed its quota.
      const old = entry.screenLimits;
      if (!old || old.fiveHour?.remaining !== limits.fiveHour?.remaining || old.week?.remaining !== limits.week?.remaining)
        entry.screenLimits = limits;
    }
    entry.sample = running ? sample : undefined;
    if (rate) entry.rate = rate;
  }

  /** Screenless programs and journals that omit token counts still have timestamped replies.
   * Use only assistant prose, never reasoning, user text, tool output, or historical pages.
   * No transcript content is retained here. */
  observeChat(name: string, pane: AgentView, body: ChatWindowBody): void {
    if (pane.kind === "shell" || pane.agent === "shell") return;
    const entry = this.forPane(name, pane);
    if (entry.chat?.gen !== body.gen) {
      entry.chat = undefined;
      entry.messageRate = undefined;
    }
    if (entry.chat && entry.chat.rev >= body.rev) return;
    for (const row of body.upserts.slice(-24)) {
      if (row.abandoned || (row.role !== "user" && row.role !== "assistant")) continue;
      const at = timeMs(row.ts);
      if (!at || at > this.now() + 60_000) continue;
      const prev = entry.chat;
      if (prev && prev.seq >= row.seq) continue;
      const chars = row.role === "assistant" ? row.parts.reduce((sum, part) =>
        part.kind === "text" && !part.truncated ? sum + part.text.length : sum, 0) : 0;
      if (prev && chars > 0 && at > prev.at) {
        const rate = outputRate(chars / 4, at - prev.at, at, "estimated");
        if (rate) entry.messageRate = rate;
      }
      entry.chat = { gen: body.gen, rev: body.rev, seq: row.seq, at };
    }
  }

  /** Follow the regular poll. Never block the multiplexer on telemetry or open a second timer. */
  async refresh(name: string, panes: readonly AgentView[], screen?: Screen): Promise<void> {
    const state = this.session(name);
    const now = this.now();
    const live = new Set(panes.map((p) => p.paneId));
    for (const id of state.panes.keys()) if (!live.has(id)) state.panes.delete(id);
    // With history off, only the viewport already requested by the phone may be observed.
    if (!this.journals || state.busy) return;
    state.busy = true;
    try {
      if (now - this.accountCheck >= 30_000) {
        this.accountCheck = now;
        await this.readAccounts();
      }
      const watched = state.viewed !== undefined && now - state.viewed <= ATTENTION_WINDOW_MS;
      const checked = new Set<string>();
      for (const pane of panes) {
        const entry = this.forPane(name, pane);
        if (pane.agent === "codex" && pane.agentSession?.kind === "id" &&
            (entry.lastIndex === undefined || now - entry.lastIndex >= (entry.title ? 5000 : 30_000))) {
          entry.lastIndex = now;
          const title = await this.codexName(pane.agentSession.value, checked).catch(() => undefined);
          if (title !== undefined) entry.title = title;
        }
        // A working terminal without counters still gets a rate on a phone viewing the list.
        // Read only its current viewport and only while a snapshot consumer is present.
        if (!watched || (pane.status !== "working" && pane.status !== "unknown")) {
          entry.sample = undefined;
          continue;
        }
        if (!screen || pane.status !== "working" || now < (entry.skipScreenUntil ?? 0)) continue;
        if (entry.lastScreen !== undefined && now - entry.lastScreen < 2000) continue;
        const raw = await screen(pane.paneId).catch(() => null);
        if (raw && state.panes.get(pane.paneId) === entry && this.sessions.get(name) === state)
          this.observeScreen(name, pane, raw);
      }
    } catch {
      // A failed display probe never fails the session poll.
    } finally {
      state.busy = false;
    }
  }

  /** Reuse the small name index for the whole home, even when several tabs are active. */
  private async indexName(home: string, id: string, checked: Set<string>): Promise<string | undefined> {
    const file = join(home, "session_index.jsonl");
    if (checked.has(file)) return this.indexes.get(file)?.names.get(id);
    checked.add(file);
    const st = await lstat(file).catch(() => null);
    if (!st?.isFile() || !await containedRealpath(file, home)) {
      this.indexes.delete(file);
      return undefined;
    }
    const memo = this.indexes.get(file);
    if (memo && st.size === memo.size && st.mtimeMs === memo.mtimeMs) return memo.names.get(id);
    const tail = await tailBytes(file, 512 * 1024);
    const names = new Map<string, string>();
    for (const line of tail.text.split("\n").slice(tail.complete ? 0 : 1)) {
      const row = parse(line);
      const key = asText(row?.id);
      if (!key || !isCodexSessionId(key)) continue;
      const value = sessionTitle(row?.thread_name);
      if (value) names.set(key.toLowerCase(), value);
    }
    this.indexes.set(file, { names, size: tail.size, mtimeMs: tail.mtimeMs });
    return names.get(id);
  }

  /** Look up only the validated session in its own Codex home. For an older name outside the
   * bounded index, Codex also stores threads.name. Never read threads.title or its preview, which
   * can contain the entire first prompt. A missing database or an older schema is fine. */
  private async codexName(id: string, checked: Set<string>): Promise<string | undefined> {
    if (!isCodexSessionId(id)) return undefined;
    const log = await this.journals?.codex?.source.resolve({ kind: "id", value: id });
    if (!log) return undefined;
    for (const root of this.roots.codex) {
      if (basename(root) !== "sessions" || !await containedRealpath(log, root)) continue;
      const home = dirname(root);
      const name = await this.indexName(home, id.toLowerCase(), checked);
      if (name) return name;
      const file = join(home, "state_5.sqlite");
      if (!(await lstat(file)).isFile() || !await containedRealpath(file, home)) return undefined;
      const db = new Database(file, { readonly: true });
      try {
        const row = db.query<{ name: string | null }, [string]>(
          "SELECT name FROM threads WHERE id = ? LIMIT 1",
        ).get(id.toLowerCase());
        return sessionTitle(row?.name);
      } finally {
        db.close();
      }
    }
    return undefined;
  }

  /** Optional display files for the standard single-profile setup. No auth/config file is read.
   * A custom journal root cannot be associated with this user's default account. */
  private async readAccounts(): Promise<void> {
    const profiles = {
      codex: join(this.home, ".codex", "sessions"),
      claude: join(this.home, ".claude", "projects"),
      opencode: join(this.home, ".local", "share", "opencode"),
    };
    for (const agent of ["codex", "claude", "opencode"] as const) {
      const roots = this.roots[agent];
      if (roots.length !== 1 || !roots[0] || resolve(roots[0]) !== resolve(profiles[agent])) continue;
      const file = join(this.usageDir, agent + ".json");
      try {
        const stat = await lstat(file);
        if (!stat.isFile() || stat.size > 64 * 1024) {
          this.accounts.delete(agent);
          continue;
        }
        const record = parse(await Bun.file(file).slice(0, 64 * 1024).text());
        this.accounts.set(agent, record ? localLimits(record) : {});
      } catch {
        this.accounts.delete(agent);
      }
    }
  }
}

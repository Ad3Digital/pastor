import { Database } from "bun:sqlite";
import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { codexLimits, journalReading, localLimits, mergeReading, screenReading, sessionTitle } from "./agent-usage.ts";
import type { JsonObject } from "./json.ts";
import { UsageTracker } from "./usage-tracker.ts";
import { ATTENTION_WINDOW_MS } from "./state-engine.ts";
import { resolveJournalRoots } from "./config.ts";
import { buildJournalRegistry } from "./journal/registry.ts";
import { CacheTracker } from "./cache/tracker.ts";
import { MUX_AGENT_NAMES, MUX_SCREENLESS_AGENT_NAMES } from "./mux/agents.ts";
import { paneName } from "./pane-name.ts";
import { toPaneWire, type AgentView } from "./types.ts";

const NOW = 1_795_900_000_000;
const id = "019abcde-aaaa-7081-8abc-012345678901";
const other = "019abcde-bbbb-7081-8abc-012345678902";
const weekly = { window_minutes: 10080, used_percent: 53.1, resets_at: NOW / 1000 + 400 };
const five = { window_minutes: 300, used_percent: 100, resets_at: NOW / 1000 + 100 };
const iso = (n: number) => new Date(NOW + n).toISOString();
const row = (ms: number, fields: JsonObject) => JSON.stringify({ timestamp: iso(ms), ...fields });
const event = (ms: number, fields: JsonObject) => row(ms, { type: "event_msg", payload: fields });
const pane: AgentView = {
  paneId: "one", workspaceId: "w", workspaceLabel: "test", workspaceNumber: 1, tabId: "t", status: "working",
  focused: false, agent: "codex", cwd: "/tmp", agentSession: { kind: "id", value: id },
};

describe("allowance windows", () => {
  test("uses durations and remaining percent, including weekly-only and exhausted plans", () => {
    const limits = codexLimits({ primary: weekly, secondary: five }, NOW);
    expect(limits?.week).toEqual({ observedAt: NOW, remaining: 46.9, resetsAt: NOW + 400000 });
    expect(limits?.fiveHour?.remaining).toBe(0);
    const next = mergeReading(limits, codexLimits({ primary: weekly }, NOW + 10));
    expect(next?.fiveHour).toBeUndefined();
    expect(next?.week?.remaining).toBe(46.9);
    expect(mergeReading(limits, codexLimits({ primary: { ...weekly, window_minutes: 43200 } }, NOW))?.week).toBeUndefined();
    expect(codexLimits({ primary: weekly, limit_id: "codex_other_model" }, NOW)).toBeUndefined();
    expect(codexLimits({ primary: { ...five, used_percent: 102 } }, NOW)).toBeUndefined();
  });

  test("local limits use fractions and ignore unrelated rows, accounts and context meters", () => {
    const data = { ready: true, limitsFetchedAt: NOW, limitsStale: true, limits: [
      { label: "5h window", percent: 0.4, resetsAt: iso(1100) },
      { label: "Weekly (7-day)", percent: 0.755 },
      { label: "Fable Weekly", percent: 0.02 },
    ] };
    expect(localLimits(data).fiveHour).toEqual({ remaining: 60, observedAt: NOW, stale: true, resetsAt: NOW + 1100 });
    expect(localLimits(data).week?.remaining).toBe(24.5);
    expect(localLimits({ ...data, ready: false })).toEqual({});
    expect(localLimits({ ...data, limits: [{ label: "Context", percent: 0.4 }] })).toEqual({});
  });
});

describe("rates", () => {
  test("a tool delay and repeated Codex token_count do not count as generated tokens", () => {
    const info = { total_token_usage: { output_tokens: 952 }, last_token_usage: { output_tokens: 100 } };
    const result = journalReading("codex", ["clipped", event(0, { type: "task_started" }),
      row(2000, { type: "token_usage_record", payload: { thread_token_usage: info.total_token_usage, usage: { output_tokens: 100 } } }),
      event(8000, { type: "token_count", rate_limits: { primary: weekly }, info }),
      event(8500, { type: "token_count", info }),
    ]);
    expect(result.rate).toEqual({ tps: 50, at: NOW + 2000, basis: "interval" });
    expect(result.week?.remaining).toBe(46.9);
    const legacy = journalReading("codex", [event(0, { type: "user_message" }),
      event(4000, { type: "token_count", info }), event(4900, { type: "token_count", info })]);
    expect(legacy.rate?.tps).toBe(25);
  });

  test("Claude and Pi use output only, never a title inferred from user text", () => {
    const result = journalReading("claude", [
      row(0, { type: "user", message: { role: "user", content: "forged title" } }),
      row(1000, { type: "assistant", message: { id, usage: { input_tokens: 2900, output_tokens: 33 } } }),
      row(2000, { type: "assistant", message: { id, usage: { input_tokens: 2900, output_tokens: 70 } } }),
    ]);
    expect(result.rate?.tps).toBe(35);
    expect(result.title).toBeUndefined();
    const pi = journalReading("pi", [
      row(10, { type: "session_info", name: "Render CI" }),
      row(2000, { type: "message", message: { role: "assistant", durationMs: 1500, usage: { output: 60 } } }),
    ]);
    expect(pi.rate?.tps).toBe(40);
    expect(pi.title).toBe("Render CI");
    expect(sessionTitle("   Title\u0001\r\n Clean ")).toBe("Title Clean");
    expect(sessionTitle("👍".repeat(200))?.length).toBe(240);
  });

  test("a screen fallback needs a real append, ignores a repainted prompt and labels estimates", () => {
    const held = screenReading("The answer\n› question", NOW).sample;
    expect(screenReading("The answer\n› changed", NOW + 510, held).rate).toBeUndefined();
    expect(screenReading("Totally different", NOW + 520, held).rate).toBeUndefined();
    expect(screenReading("The answer is still in progress", NOW + 2000, held).rate?.basis).toBe("estimated");
    expect(screenReading("model · 35,4 tokens/s", NOW).rate).toEqual({ at: NOW, basis: "reported", tps: 35.4 });
  });
});

test("all terminal agents get individual screen rates and only the Codex footer can supply its limits", () => {
  let now = NOW;
  const tracker = new UsageTracker({}, resolveJournalRoots({}, "/tmp/fixtures"), () => now);
  const frame = "─".repeat(80);
  const footer = "\n" + frame + "\n› Ask Codex to do anything\n" + frame +
    "\n  gpt-5.4 default · /test/work · 5h 78% left · weekly 62% left · Context 100% left\n  ← for agents · ? for shortcuts";
  for (const agent of MUX_AGENT_NAMES) {
    const current = { ...pane, agent };
    tracker.observeScreen("test", current, "A reply" + footer);
    now += 2500;
    tracker.observeScreen("test", current, "A reply with another sentence" + footer);
    const usage = tracker.decorate("test", current).usage;
    expect(usage?.rate?.basis).toBe("estimated");
    expect(usage?.fiveHour?.remaining).toBe(agent === "codex" ? 78 : undefined);
    expect(usage?.week?.remaining).toBe(agent === "codex" ? 62 : undefined);
    expect(tracker.decorate("sibling", current).usage).toBeUndefined();
    expect(tracker.decorate("test", { ...current, agentSession: { kind: "id", value: other } }).usage).toBeUndefined();
  }
  expect(screenReading("› send 50 tok/s", now).rate).toBeUndefined();
  expect(screenReading("The speed was 12 tokens/s until now", now).rate).toBeUndefined();
  expect(screenReading("An answer\n  gpt-5.4 · 5h 12% left · Context 7% left", now).limits).toBeUndefined();
  expect(screenReading("A" + footer.replace("5h 78% left · weekly 62% left · ", ""), now).limits).toBeUndefined();
});

test("screenless journal estimates ignore user content, tool parts, old rows and duplicate upserts", () => {
  const tracker = new UsageTracker({}, resolveJournalRoots({}, "/tmp/fixtures"), () => NOW);
  for (const agent of MUX_SCREENLESS_AGENT_NAMES) {
    const current = { ...pane, agent };
    const last = { role: "assistant" as const, uuid: "y", seq: 2, ts: iso(0), parts: [
      { kind: "text" as const, text: "a".repeat(80) }, { kind: "text" as const, truncated: true, text: "b".repeat(80) },
    ] };
    const body = { page: "live" as const, head: 2, oldest: 1, gen: 7, rev: 2, hasOlder: false, queued: [], upserts: [
      { role: "user" as const, seq: 1, uuid: "x", ts: iso(-2000), parts: [{ kind: "text" as const, text: "u".repeat(1000) }] },
      last,
    ] };
    tracker.observeChat("test", current, body);
    expect(tracker.decorate("test", current).usage?.rate).toEqual({ tps: 10, at: NOW, basis: "estimated" });
    tracker.observeChat("test", current, { ...body, rev: 3, upserts: [{ ...last, ts: iso(800) }] });
    expect(tracker.decorate("test", current).usage?.rate?.tps).toBe(10);
    tracker.observeChat("test", current, { ...body, gen: 8, upserts: [{ ...last, abandoned: true }] });
    expect(tracker.decorate("test", current).usage).toBeUndefined();
  }
});

test("undated resets cannot keep a five-hour or weekly limit alive beyond its window", () => {
  let now = NOW;
  const tracker = new UsageTracker({}, resolveJournalRoots({}, "/tmp/fixtures"), () => now);
  const limits = { hasOwnLimits: true, fiveHour: { remaining: 0, observedAt: NOW }, week: { remaining: 44, observedAt: NOW } };
  expect(tracker.decorate("test", pane, limits).usage?.fiveHour?.remaining).toBe(0);
  now += 5 * 3600_000;
  expect(tracker.decorate("test", pane, limits).usage?.fiveHour).toBeUndefined();
  expect(tracker.decorate("test", pane, limits).usage?.week?.stale).toBe(true);
  now += 7 * 24 * 3600_000;
  expect(tracker.decorate("test", pane, limits).usage).toBeUndefined();
});

const cleanup: string[] = [];
afterEach(async () => {
  for (const path of cleanup.splice(0)) await rm(path, { recursive: true, force: true });
});

test("bounded probe, index renames, snapshots and expiry stay scoped to the correct conversation", async () => {
  const home = await mkdtemp(join(tmpdir(), "pastor-usage-"));
  cleanup.push(home);
  const roots = resolveJournalRoots({}, home);
  const registry = buildJournalRegistry(roots);
  const dir = join(home, ".codex", "sessions", "2026", "11", "12");
  await mkdir(dir, { recursive: true });
  const index = join(home, ".codex", "session_index.jsonl");
  const initial = JSON.stringify({ id, thread_name: "Atualize o pastor para celular", title: "private request" });
  await writeFile(index, initial + "\n" + JSON.stringify({ id: other, thread_name: "wrong pane" }));
  await writeFile(join(dir, "rollout-test-" + id + ".jsonl"), [
    event(-2000, { type: "task_started" }),
    event(0, { type: "token_count", rate_limits: { primary: weekly }, info: { last_token_usage: { output_tokens: 70 } } }),
  ].join("\n"));
  await writeFile(join(home, "codex.json"), JSON.stringify({
    ready: true, limitsFetchedAt: NOW, limits: [{ label: "5h window", percent: 0.6 }], account: "private login",
  }));
  let now = NOW;
  const tracker = new UsageTracker(registry, roots, () => now, home, home);
  const cache = new CacheTracker(registry, { overrides: async () => [] }, () => now);
  let reads = 0;
  const viewport = async () => { reads++; return "Working"; };
  await tracker.refresh("test", [pane], viewport);
  await cache.refresh([pane]);
  expect(reads).toBe(0);
  const reading = cache.reading(id, "codex");
  expect(reading?.rate?.tps).toBe(35);
  expect(cache.reading(id, "claude")).toBeUndefined();
  tracker.noteView("test");
  const decorated = tracker.decorate("test", pane, reading);
  expect(paneName(decorated)).toBe("Atualize o pastor para celular");
  expect(decorated.usage?.week?.remaining).toBe(46.9);
  expect(decorated.usage?.fiveHour).toBeUndefined();
  expect(tracker.decorate("test", pane).usage?.fiveHour?.remaining).toBe(40);
  const wire = JSON.stringify(toPaneWire(decorated, () => true, () => false));
  for (const hidden of [id, other, "wrong pane", "private", dir, "hasOwnLimits"]) expect(wire).not.toContain(hidden);
  expect(tracker.decorate("other", pane).sessionName).toBeUndefined();
  expect(tracker.decorate("test", { ...pane, agentSession: { kind: "id", value: other } }).sessionName).toBeUndefined();
  now += 8100;
  await writeFile(index, initial + "\n" + JSON.stringify({ id, thread_name: "Changed title" }));
  await tracker.refresh("test", [pane], viewport);
  await tracker.refresh("test", [pane], viewport);
  expect(reads).toBe(1);
  expect(tracker.decorate("test", pane, reading).sessionName).toBe("Changed title");
  now += 500_000;
  expect(tracker.decorate("test", pane, reading).usage?.week).toBeUndefined();
  await tracker.refresh("test", [], viewport);
  expect(tracker.decorate("test", pane, reading).sessionName).toBeUndefined();
  tracker.retain([]);
});

test("older Codex sessions use the exact saved name even without an index, never a prompt or another title", async () => {
  const home = await mkdtemp(join(tmpdir(), "pastor-titles-"));
  cleanup.push(home);
  const roots = resolveJournalRoots({}, home);
  const directory = join(home, ".codex", "sessions", "2026", "12", "13");
  await mkdir(directory, { recursive: true });
  for (const key of [id, other]) await writeFile(join(directory, "rollout-qa-" + key + ".jsonl"), "{}\n");
  const db = new Database(join(home, ".codex", "state_5.sqlite"));
  db.run("CREATE TABLE threads (id TEXT PRIMARY KEY, name TEXT, title TEXT)");
  db.run("INSERT INTO threads VALUES (?, ?, ?)", [id, "Comprovar o título", "private prompt"]);
  db.run("INSERT INTO threads VALUES (?, NULL, ?)", [other, "other private prompt"]);
  db.close();
  const tracker = new UsageTracker(buildJournalRegistry(roots), roots, () => NOW, home, home);
  const sibling = { ...pane, paneId: "two", agentSession: { kind: "id" as const, value: other } };
  await tracker.refresh("paired", [pane, sibling], async () => null);
  expect(tracker.decorate("paired", pane).sessionName).toBe("Comprovar o título");
  expect(tracker.decorate("paired", sibling).sessionName).toBeUndefined();
});

test("a crew sweep cannot start or prolong screen sampling after the phone leaves", async () => {
  const home = await mkdtemp(join(tmpdir(), "pastor-screen-"));
  cleanup.push(home);
  const roots = resolveJournalRoots({}, home);
  let at = NOW;
  const tracker = new UsageTracker(buildJournalRegistry(roots), roots, () => at, home, home);
  const current = { ...pane, agent: "pi" };
  let reads = 0;
  const viewport = async () => { reads++; return "working"; };
  tracker.decorate("primary", current);
  await tracker.refresh("primary", [current], viewport);
  expect(reads).toBe(0);
  tracker.noteView("primary");
  await tracker.refresh("primary", [current], viewport);
  await tracker.refresh("other", [current], viewport);
  expect(reads).toBe(1);
  at += ATTENTION_WINDOW_MS + 1;
  tracker.decorate("primary", current);
  await tracker.refresh("primary", [current], viewport);
  expect(reads).toBe(1);
});

test("history-off mode observes only reads the user requested and never opens profile files", async () => {
  const home = await mkdtemp(join(tmpdir(), "pastor-private-"));
  cleanup.push(home);
  const tracker = new UsageTracker(null, resolveJournalRoots({}, home), () => NOW, home, home);
  await writeFile(join(home, "codex.json"), JSON.stringify({
    ready: true, updatedAt: iso(0), limits: [{ label: "5h window", percent: 0.05 }],
  }));
  let calls = 0;
  tracker.noteView("test");
  tracker.decorate("test", pane);
  await tracker.refresh("test", [pane], async () => { calls++; return "unrequested"; });
  expect(calls).toBe(0);
  expect(tracker.decorate("test", pane).usage).toBeUndefined();
  tracker.observeScreen("test", pane, "model · 20 tok/s");
  expect(tracker.decorate("test", pane).usage?.rate?.tps).toBe(20);
  await tracker.refresh("test", [], async () => null);
  expect(tracker.decorate("test", pane).usage).toBeUndefined();
});

test("a custom home cannot inherit the standard account's five hours", async () => {
  const home = await mkdtemp(join(tmpdir(), "pastor-profile-"));
  cleanup.push(home);
  const roots = resolveJournalRoots({ PASTOR_CODEX_ROOT: join(home, "second", "sessions") }, home);
  const tracker = new UsageTracker({}, roots, () => NOW, home, home);
  await writeFile(join(home, "codex.json"), JSON.stringify({
    ready: true, updatedAt: iso(0), limits: [{ label: "5h window", percent: 0.05 }],
  }));
  await tracker.refresh("test", [pane], async () => null);
  expect(tracker.decorate("test", pane).usage).toBeUndefined();
});

import { describe, expect, test } from "bun:test";

import { HerdrAppMux } from "./adapter.ts";
import { FakeHc } from "./fixture.ts";
import { firstPaint, withPaint } from "./paint.ts";

import type { JsonObject, JsonValue } from "../../json.ts";
import {
  HC_HELD_TEXT_MS,
  HcClient,
  HcError,
  hcBinaryCandidates,
  hcSessionEnv,
  parseHcStatus,
  replyOf,
  resolveHcBinary,
  type HcCallOptions,
  type HcStream,
  type HcStreamHandlers,
  type HcWire,
} from "./client.ts";

interface Call {
  readonly method: string;
  readonly params: JsonObject;
  readonly own: boolean;
}

/** A scripted wire: it records every call and answers from a table, as the core would. */
class ScriptedWire implements HcWire {
  readonly calls: Call[] = [];
  readonly answers = new Map<string, JsonValue | HcError>();
  handlers: HcStreamHandlers | null = null;
  closed = 0;
  paint: ReturnType<typeof firstPaint> = null;

  observe() {
    return Promise.resolve(this.paint);
  }

  call(method: string, params: JsonObject, options: HcCallOptions = {}): Promise<JsonValue> {
    this.calls.push({ method, params, own: options.own === true });
    const answer = this.answers.get(method) ?? null;
    return answer instanceof HcError ? Promise.reject(answer) : Promise.resolve(answer);
  }

  stream(_method: string, _params: JsonObject, handlers: HcStreamHandlers): HcStream {
    this.handlers = handlers;
    return {
      close: () => {
        this.closed += 1;
      },
    };
  }

  writes(): Call[] {
    return this.calls.filter((call) => call.own);
  }
}

const LIVE: JsonObject = { address: "t7", state: "live", cwd: "/home/dev", title: "", labels: {} };

function clientAt(clock: { now: number }) {
  const wire = new ScriptedWire();
  wire.answers.set("terminal.get", LIVE);
  return { wire, client: new HcClient(wire, 5000, () => clock.now) };
}

describe("text goes in together with Enter", () => {
  test("typed text is held, and the Enter that follows sends both as one terminal.send", async () => {
    const { wire, client } = clientAt({ now: 0 });
    await client.typeText("t7", "olá, ");
    await client.typeText("t7", "tudo bem?");
    expect(wire.writes()).toEqual([]);
    await client.pressKeys("t7", ["enter"]);
    expect(wire.writes()).toEqual([{ method: "terminal.send", params: { terminal: "t7", text: "olá, tudo bem?" }, own: true }]);
  });

  test("keys after that Enter go out as keys, in order", async () => {
    const { wire, client } = clientAt({ now: 0 });
    await client.typeText("t7", "/model");
    await client.pressKeys("t7", ["enter", "down", "enter"]);
    expect(wire.writes().map((call) => [call.method, call.params])).toEqual([
      ["terminal.send", { terminal: "t7", text: "/model" }],
      ["terminal.keys", { terminal: "t7", keys: ["down", "enter"] }],
    ]);
  });

  test("any other first key drops the held text, because the program never received it", async () => {
    const { wire, client } = clientAt({ now: 0 });
    await client.typeText("t7", "a draft nobody sent");
    await client.pressKeys("t7", ["ctrl+c"]);
    await client.pressKeys("t7", ["enter"]);
    expect(wire.writes().map((call) => [call.method, call.params])).toEqual([
      ["terminal.keys", { terminal: "t7", keys: ["ctrl+c"] }],
      ["terminal.keys", { terminal: "t7", keys: ["enter"] }],
    ]);
  });

  test("held text does not outlive its window", async () => {
    const clock = { now: 0 };
    const { wire, client } = clientAt(clock);
    await client.typeText("t7", "stale");
    clock.now = HC_HELD_TEXT_MS + 1;
    await client.pressKeys("t7", ["enter"]);
    expect(wire.writes().map((call) => call.method)).toEqual(["terminal.keys"]);
  });

  test("text is held per terminal", async () => {
    const { wire, client } = clientAt({ now: 0 });
    await client.typeText("t7", "for seven");
    await client.pressKeys("t8", ["enter"]);
    expect(wire.writes().map((call) => [call.method, call.params])).toEqual([["terminal.keys", { terminal: "t8", keys: ["enter"] }]]);
  });

  test("text aimed at a terminal that has gone is refused now, not held", async () => {
    const { wire, client } = clientAt({ now: 0 });
    wire.answers.set("terminal.get", new HcError("not_found", 'no terminal "t9"'));
    await expect(client.typeText("t9", "lost")).rejects.toThrow('no terminal "t9"');
    wire.answers.set("terminal.get", { ...LIVE, state: "finished" });
    await expect(client.typeText("t7", "lost")).rejects.toThrow("has ended");
  });

  test("submitText is one terminal.send, with held text in front", async () => {
    const { wire, client } = clientAt({ now: 0 });
    await client.typeText("t7", "first ");
    await client.submitText("t7", "second");
    expect(wire.writes()).toEqual([{ method: "terminal.send", params: { terminal: "t7", text: "first second" }, own: true }]);
  });

  test("a send the core refuses leaves nothing held", async () => {
    const { wire, client } = clientAt({ now: 0 });
    wire.answers.set("terminal.send", new HcError("blocked", "the program is blocked"));
    await client.typeText("t7", "into a dialog");
    await expect(client.pressKeys("t7", ["enter"])).rejects.toThrow("blocked");
    wire.answers.delete("terminal.send");
    await client.pressKeys("t7", ["enter"]);
    expect(wire.writes().map((call) => call.method)).toEqual(["terminal.send", "terminal.keys"]);
  });
});

describe("reading the core's records", () => {
  test("a missing listing is a failed poll, not an empty herd", async () => {
    const wire = new ScriptedWire();
    await expect(new HcClient(wire).listTerminals()).rejects.toThrow("terminal list");
    wire.answers.set("terminal.list", { terminals: [] });
    await expect(new HcClient(wire).listTerminals()).resolves.toEqual([]);
  });

  test("a broken connection gets one new list read, but a core refusal is final", async () => {
    class BrokenWire extends ScriptedWire {
      attempts = 0;
      override call(method: string, params: JsonObject, options?: HcCallOptions) {
        if (++this.attempts === 1) return Promise.reject(new Error("connection lost"));
        return super.call(method, params, options);
      }
    }
    const wire = new BrokenWire();
    wire.answers.set("terminal.list", { terminals: [LIVE] });
    const client = new HcClient(wire);
    await expect(client.listTerminals()).resolves.toHaveLength(1);
    expect(wire.attempts).toBe(2);
    wire.answers.set("terminal.list", new HcError("blocked", "blocked"));
    await expect(client.listTerminals()).rejects.toThrow("blocked");
    expect(wire.attempts).toBe(3);
  });

  test("an alternate screen keeps its own colours and never asks hc to scroll it", async () => {
    const wire = new ScriptedWire();
    const frame = "\x1b[3g\x1b[Hsecret\x1b[1;1H\x1b[0m\x1b[?1049h\x1b[3g\x1b[9G\x1bH\x1b[H" +
      "\x1b[38;2;90;60;12mOlá\x1b[0m\r\nteste\x1b[2;6H\x1b[0m\x1b]2;title\x07";
    wire.paint = firstPaint(frame);
    wire.answers.set("terminal.read", { text: "Olá\nteste", complete: true });
    const client = new HcClient(wire);
    await expect(client.readTerminal("t7", 200, "preserve")).resolves.toEqual({
      text: "\x1b[38;2;90;60;12mOlá\x1b[0m\nteste", complete: false,
    });
    expect(wire.calls[0]?.params.lines).toBe(0);
    await expect(client.readTerminal("t7", 0, "strip")).resolves.toEqual({ text: "Olá\nteste", complete: true });
  });

  test("match scrollback, wraps and padding without importing control bytes or a different screen", () => {
    const frame = "\x1b[H\x1b[2J\x1b[32mbefore\x1b[0m\r\n\n\n\x1b[H\x1b[2J\x1b[3g\x1b[H" +
      "\x1b[38;5;4mcell \x1b[0m\r\nphone\x1b[48;5;2m  \x1b[0m\x1b[2;6H\x1b[0m";
    expect(firstPaint(frame.slice(0, -1))).toBeNull();
    const paint = firstPaint(frame)!;
    expect(withPaint("before\ncell phone", paint)).toBe("\x1b[32mbefore\x1b[0m\n\x1b[38;5;4mcell \x1b[0mphone\x1b[48;5;2m\x1b[0m");
    expect(withPaint("different", paint)).toBe("different");
    expect(withPaint("cell phone", { ...paint, rows: ["\x1b]52;clipboard\x07cell phone"] })).toBe("cell phone");
    expect(withPaint("\x1b[33mnative", paint)).toBe("\x1b[33mnative");
  });

  test("an advancing counter never replaces fresh text or strips the rest of an alternate screen", () => {
    const rows = ["\x1b[32mBuild\x1b[0m", "\x1b[33m19%\x1b[0m", "\x1b[34mLog\x1b[0m"];
    const fresh = "Build\n20%\nLog";
    expect(withPaint(fresh, { alternate: true, rows })).toBe("\x1b[32mBuild\x1b[0m\n20%\n\x1b[34mLog\x1b[0m");
    // A scrolling history or a reflow cannot be aligned by screen coordinates.
    expect(withPaint(fresh, { alternate: false, rows })).toBe(fresh);
    expect(withPaint(fresh, { alternate: true, rows: ["other", ...rows] })).toBe(fresh);
  });

  test("a slow history read falls back to a fresh viewport, never to cached output", async () => {
    class BusyWire extends ScriptedWire {
      override call(method: string, params: JsonObject, options?: HcCallOptions) {
        if (params.lines !== 0) {
          expect(options?.own).toBe(true);
          return Promise.reject(new HcError("cancelled", "timeout"));
        }
        return super.call(method, params, options);
      }
    }
    const wire = new BusyWire();
    wire.answers.set("terminal.read", { text: "still here" });
    const client = new HcClient(wire);
    await expect(client.readTerminal("t7", 200, "preserve")).resolves.toEqual({ text: "still here", complete: false });
  });

  test("styled grids request ANSI and plain grids omit the format", async () => {
    const { wire, client } = clientAt({ now: 0 });
    const mux = new HerdrAppMux(client);
    const text = "\u001b[31mred\u001b[0m";
    wire.answers.set("terminal.read", { text, complete: true });
    await expect(mux.readGrid("t7", { scope: "recent", lines: 20, styling: "preserve" }))
      .resolves.toMatchObject({ value: { text, truncated: false } });
    wire.answers.set("terminal.read", { text: "red", complete: true });
    await expect(mux.readGrid("t7", { scope: "recent", lines: 20, styling: "strip" }))
      .resolves.toMatchObject({ value: { text: "red" } });
    expect(wire.calls.map((call) => call.params)).toEqual([
      { terminal: "t7", lines: 20, format: "ansi" },
      { terminal: "t7", lines: 20 },
    ]);
  });


  test("keeps a named conversation from Herdr App and drops a generic program label", async () => {
    const wire = new ScriptedWire();
    const status = { app: "codex", state: "working" };
    const id = "019abcde-aaaa-7081-8abc-012345678901";
    const labels = { "resume.agent": "codex", "resume.session": id };
    wire.answers.set("terminal.list", { terminals: [
      { ...LIVE, name: "Planejar o curso", status, labels },
      { ...LIVE, address: "t8", name: "Codex", status },
    ] });
    const { panes } = await new HerdrAppMux(new HcClient(wire)).snapshot();
    expect(panes[0]).toMatchObject({ paneId: "t7", paneLabel: "Planejar o curso", agentSession: { kind: "id", value: id } });
    expect(panes[1]?.paneLabel).toBeUndefined();
  });

  test("a terminal is read field by field, with a default where the core said nothing", async () => {
    const wire = new ScriptedWire();
    wire.answers.set("terminal.list", {
      terminals: [
        {
          address: "t3k",
          state: "live",
          cwd: "/home/pl1",
          title: "Aulas",
          name: "Planejar o curso",
          labels: { "herdr.space": "sp1", where: "praticas / Claude Code", odd: 7 },
          status: { app: "claude-code", state: "idle" },
          foreground: { name: "claude", argv: ["claude", "--resume", "abc"], cwd: "/home/pl1/aulas", pid: 9 },
          parent: null,
          created_ms: 1795367908576,
        },
        { address: "t4", state: "live" },
        { state: "live" },
      ],
    });
    const terminals = await new HcClient(wire).listTerminals();
    expect(terminals).toEqual([
      {
        address: "t3k",
        state: "live",
        cwd: "/home/pl1",
        title: "Aulas",
        name: "Planejar o curso",
        labels: { "herdr.space": "sp1", where: "praticas / Claude Code" },
        status: { app: "claude-code", state: "idle" },
        foreground: { name: "claude", argv: ["claude", "--resume", "abc"], cwd: "/home/pl1/aulas" },
        parent: "",
        createdMs: 1795367908576,
      },
      { address: "t4", state: "live", cwd: "", title: "", labels: {}, status: null, foreground: null, parent: "", createdMs: 0 },
    ]);
  });

  test("a reply line is its result, or the core's error with its stable word", () => {
    expect(replyOf({ id: 1, result: { text: "ok" } })).toEqual({ text: "ok" });
    const refused = { id: 2, error: { code: -32000, data: { kind: "not_found" }, message: 'no terminal "t9"' } };
    expect(() => replyOf(refused)).toThrow(new HcError("not_found", 'no terminal "t9"'));
  });

  test("the status read names the version and the running terminals, or is not a core's answer", () => {
    expect(parseHcStatus('{"version":"0.1.22","live":4,"finished":5}\n')).toEqual({ version: "0.1.22", live: 4 });
    expect(parseHcStatus("")).toBeNull();
    expect(parseHcStatus("hc: cannot reach the core")).toBeNull();
    expect(parseHcStatus('{"version":"0.1.22"}')).toBeNull();
  });
});

describe("phone launches", () => {
  test("allocate a local shell without an agent argument or parent, and reject a remote result", async () => {
    const wire = new ScriptedWire();
    const client = new HcClient(wire);
    const labels = { "pastor.space": "sp0" };
    wire.answers.set("terminal.run", LIVE);
    await client.runShell("/work/olá", labels);
    expect(wire.calls).toEqual([{
      method: "terminal.run", own: true, params: { labels, cwd: "/work/olá", no_parent: true, no_notify: true },
    }]);
    wire.answers.set("terminal.run", { ...LIVE, address: "other/t7" });
    await expect(client.runShell(undefined, labels)).rejects.toThrow("local terminal");
    expect(wire.calls[1]?.params.cwd).toBeUndefined();
  });

  test("a failed allocation cleans up an unlabelled shell but leaves a desktop assignment alone", async () => {
    const wire = new ScriptedWire();
    const mux = new HerdrAppMux(new HcClient(wire));
    wire.answers.set("terminal.run", LIVE);
    await expect(mux.createSpace({ cwd: "/work" })).resolves.toMatchObject({ ok: false, reason: "refused" });
    wire.answers.set("terminal.run", { ...LIVE, address: "t8", labels: { "herdr.space": "desktop" } });
    await expect(mux.createSpace({ cwd: "/work" })).resolves.toMatchObject({ ok: false, reason: "refused" });
    expect(wire.calls.map((c) => c.method)).toEqual(["terminal.run", "terminal.kill", "terminal.run"]);
    expect(wire.calls[1]?.params).toEqual({ terminal: "t7" });
  });

  test("the new space and its sibling survive a fresh listing, even after the first pane closes", async () => {
    const fake = new FakeHc();
    const mux = new HerdrAppMux(fake);
    const created = await mux.createSpace({ label: "Aula / José", cwd: "/work" });
    if (!created.ok) throw new Error(created.detail);
    const { spaceId, paneId } = created.value;
    const tab = await mux.createTab({ spaceId, label: "Codex", cwd: "" });
    if (!tab.ok) throw new Error(tab.detail);
    expect(tab.value.cwd).toBe("/work");
    await mux.closePane(paneId);
    expect((await mux.snapshot()).panes).toContainEqual(expect.objectContaining({
      paneId: tab.value.paneId, spaceId, spaceLabel: "Aula / José", tabLabel: "Codex", focused: false,
    }));
    await mux.closePane(tab.value.paneId);
    await expect(mux.createTab({ spaceId })).resolves.toMatchObject({ ok: false, reason: "gone" });
  });
});

describe("the watch", () => {
  test("the first line is the acknowledgement, and each event after it names its terminal", () => {
    const wire = new ScriptedWire();
    const seen: string[] = [];
    const stream = new HcClient(wire).subscribe({
      onUp: () => seen.push("up"),
      onEvent: (event) => seen.push(`${event.type}:${event.terminal}`),
      onDown: (reason) => seen.push(`down:${reason}`),
    });
    wire.handlers?.onLine({ id: 1, result: { seq: 5, terminals: [] } });
    wire.handlers?.onLine({ jsonrpc: "2.0", method: "event", params: { type: "status", terminal: "t7", seq: 6, data: {} } });
    wire.handlers?.onLine({ jsonrpc: "2.0", method: "heartbeat" });
    wire.handlers?.onLine({ jsonrpc: "2.0", method: "missed", params: { seq: 9, terminals: [] } });
    stream.close();
    stream.close();
    expect(seen).toEqual(["up", "status:t7", "missed:", "down:closed"]);
    expect(wire.closed).toBeGreaterThan(0);
  });

  test("a refused subscription and an ended child each report down once", () => {
    const wire = new ScriptedWire();
    const seen: string[] = [];
    new HcClient(wire).subscribe({ onUp: () => seen.push("up"), onEvent: () => seen.push("event"), onDown: (reason) => seen.push(reason) });
    wire.handlers?.onLine({ id: 1, error: { code: -32000, data: { kind: "unavailable" }, message: "the core is restarting" } });
    wire.handlers?.onEnd("hc connect ended");
    expect(seen).toEqual(["the core is restarting"]);
  });
});

describe("finding hc", () => {
  const absent = { exists: () => false, which: () => null };

  test("Windows looks where the installer puts it, under the user's local programs", () => {
    const probe = { platform: "win32", home: "C:\\Users\\Ana", env: { LOCALAPPDATA: "C:\\Users\\Ana\\AppData\\Local" } };
    expect(hcBinaryCandidates(probe)).toEqual([
      "C:\\Users\\Ana\\AppData\\Local\\Programs\\herdr-core\\herdr-core.exe",
      "C:\\Users\\Ana\\AppData\\Local\\Programs\\herdr-core\\hc.exe",
    ]);
    // With no LOCALAPPDATA to read, it is the folder Windows puts under every profile.
    expect(hcBinaryCandidates({ ...probe, env: {} }).at(0)).toBe("C:\\Users\\Ana\\AppData\\Local\\Programs\\herdr-core\\herdr-core.exe");
  });

  test("an installed copy wins over PATH, and PATH is the last resort", () => {
    const probe = { platform: "linux", home: "/home/ana", env: {} };
    const installed = "/home/ana/.local/bin/herdr-core";
    expect(resolveHcBinary({ ...probe, exists: (path) => path === installed, which: () => "/elsewhere/hc" })).toBe(installed);
    expect(resolveHcBinary({ ...probe, ...absent, which: (name) => (name === "hc" ? "/usr/local/sbin/hc" : null) })).toBe("/usr/local/sbin/hc");
    expect(resolveHcBinary({ ...probe, ...absent })).toBeNull();
  });

  test("a named session travels as HC_SESSION, and the default session sets nothing", () => {
    expect(hcSessionEnv("")).toEqual({});
    expect(hcSessionEnv(" aula ")).toEqual({ HC_SESSION: "aula" });
  });
});

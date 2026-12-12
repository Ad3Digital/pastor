import { act, renderHook } from "@testing-library/react";

import type { Scope } from "@/lib/scope";
import { clearStatus, useStatus } from "@/lib/status";
import type { AgentStatus, AgentView } from "@/lib/types";
import { fixtureAgents, fixtureCrewSessions, fixtureServers } from "@/test/handlers";
import { useAgentTransitions } from "./use-transitions";

function agent(status: AgentStatus, details: Partial<AgentView> = {}): AgentView {
  return { ...fixtureAgents[1]!, ...details, status };
}

interface Reading {
  rows: AgentView[];
  scope?: Scope;
}

function observe(agents: AgentView[], open: string | null = null) {
  return renderHook<ReturnType<typeof useStatus>, Reading>(({ rows, scope }) => {
    useAgentTransitions({
      agents: rows, scope: scope ?? {}, servers: fixtureServers, sessions: fixtureCrewSessions,
    }, open);
    return useStatus();
  }, { initialProps: { rows: agents } });
}

afterEach(() => { act(clearStatus); });

it("counts working to idle once, as the bridge does for a completed turn", () => {
  const { result, rerender } = observe([agent("working")]);
  expect(result.current).toBeNull();
  rerender({ rows: [agent("idle")] });
  const message = result.current;
  expect(message).toMatchObject({ tone: "success", text: expect.stringContaining("codex") });
  rerender({ rows: [agent("idle")] });
  expect(result.current).toBe(message);
});

it("opening an existing request or clearing one silently has no completion banner", () => {
  const { result, rerender } = observe([agent("blocked")]);
  expect(result.current).toBeNull();
  rerender({ rows: [agent("idle")] });
  expect(result.current).toBeNull();
});

it("keeps the open conversation quiet but reports its namesake on a different computer", () => {
  const lead = { host: "bluefin" };
  const other = { host: "workshop", workspaceLabel: "moonward" };
  const { result, rerender } = observe([agent("working", lead), agent("working", other)], "w2:p1");
  rerender({ rows: [agent("done", lead), agent("working", other)] });
  expect(result.current).toBeNull();
  rerender({ rows: [agent("done", lead), agent("blocked", other)] });
  expect(result.current).toMatchObject({ tone: "warn", text: expect.stringContaining("moonward") });
});

it("distinguishes two copies of the same pane id in a widened session list", () => {
  const first = { host: "bluefin", session: "default" };
  const second = { host: "bluefin", session: "pastor-demo", workspaceLabel: "another" };
  const { result, rerender } = observe([agent("working", second), agent("working", first)], "w2:p1");
  rerender({ rows: [agent("working", first), agent("done", second)] });
  expect(result.current).toMatchObject({ tone: "success", text: expect.stringContaining("another") });
});

it("switching to a different session with untagged rows starts a new observation", () => {
  const { result, rerender } = observe([agent("working")]);
  rerender({ rows: [agent("blocked")], scope: { session: "pastor-demo" } });
  expect(result.current).toBeNull();
});

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fixtureAgents } from "@/test/handlers";
import type { AgentView } from "@/lib/types";
import { conversationName } from "@/lib/pane-name";
import { AgentSpeed, overviewAgent, UsageBar } from "./usage-bar";

const codex = fixtureAgents[1]!;
const claude = fixtureAgents[0]!;

describe("conversation usage", () => {
  it("keeps one provider reading together, even with a fresher rate on another pane", () => {
    const now = Date.now();
    const older = { ...codex, usage: { fiveHour: { observedAt: now - 1, remaining: 70 } } };
    const newer = { ...codex, usage: { week: { observedAt: now, remaining: 45 } } };
    const different: AgentView = {
      ...claude, usage: { week: { observedAt: now, remaining: 19 }, rate: { at: now, basis: "reported", tps: 32 } },
    };
    expect(overviewAgent([different, older, newer], now)).toBe(newer);
    expect(overviewAgent([older, newer, different], now)).toBe(newer);
    expect(overviewAgent([different, { ...newer, kind: "shell" }], now)).toBe(different);
    const { container } = render(<UsageBar overview pane={newer} />);
    expect(container).toHaveTextContent("45%");
    expect(container).not.toHaveTextContent("70%");
    expect(container).toHaveTextContent("— tok/s");
  });

  it("drops expired limits, including a missing reset and a five-hour window at zero", () => {
    const now = Date.now();
    const current = { remaining: 0, observedAt: now };
    const { rerender, container } = render(<UsageBar pane={{ ...codex, usage: { fiveHour: current } }} />);
    expect(container).toHaveTextContent("0%");
    rerender(<UsageBar pane={{ ...codex, usage: {
      fiveHour: { remaining: 55, observedAt: now - 5 * 3600_000 },
      week: { remaining: 48, observedAt: now - 50_000, resetsAt: now - 1 },
    } }} />);
    expect(container.textContent).not.toContain("%");
  });

  it("labels estimates, explains the source and omits invalid rates and shells", () => {
    const now = Date.now();
    const pane: AgentView = { ...codex, usage: {
      rate: { tps: 41, basis: "estimated", at: now },
      week: { remaining: 12, observedAt: now - 16 * 60_000 },
    } };
    const { rerender, container } = render(<UsageBar pane={pane} />);
    expect(container).toHaveTextContent("≈41 tok/s");
    expect(container).toHaveTextContent("~12%");
    fireEvent.click(screen.getByRole("button", { name: /Remaining limits/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent(/Estimated/);
    expect(screen.getByRole("dialog")).toHaveTextContent("Old reading");
    rerender(<AgentSpeed pane={{ ...pane, kind: "shell" }} showEmpty />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AgentSpeed pane={{ ...codex, usage: { rate: { tps: NaN, basis: "reported", at: now } } }} showEmpty />);
    expect(container).toHaveTextContent("— tok/s");
  });

  it("distinguishes an untitled Herdr App terminal without showing a raw path or a compound ID", () => {
    const pane = { ...codex, paneId: "t6v", paneLabel: "Codex" };
    expect(conversationName(pane)).toBe("Conversation t6v");
    expect(conversationName({ ...pane, sessionName: "Mobile inbox" })).toBe("Mobile inbox");
    expect(conversationName({ ...pane, paneLabel: "Reading", sessionName: "Mobile inbox" })).toBe("Reading");
    expect(conversationName({ ...pane, paneId: "w2:p1" })).toBe("codex");
  });
});

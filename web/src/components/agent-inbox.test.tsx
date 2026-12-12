import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import type { AgentView } from "@/lib/types";
import { fixtureAgents, fixtureShellPanes } from "@/test/handlers";
import { AgentInbox } from "./agent-inbox";

const blocked = { ...fixtureAgents[0]!, paneLabel: "Página de início", tabLabel: "Revisão" };
const working = { ...fixtureAgents[1]!, sessionName: "Mobile", host: "laptop" };
const shell = fixtureShellPanes[0]!;
const idle = { ...working, paneId: "a", sessionName: "Quiet", status: "idle" as const };
const ready = { ...idle, paneId: "b", lastActiveAt: 40, sessionName: "Done" };

function inbox(panes: AgentView[], pinned: AgentView[] = [], hidden = false) {
  const onOpen = vi.fn();
  const onShowSpaces = vi.fn();
  render(
    <AgentInbox
      headingId="summary"
      pinned={pinned}
      panes={panes}
      hidden={hidden}
      needsYouOnly={false}
      onOpen={onOpen}
      onShowSpaces={onShowSpaces}
      renderRow={(pane) => <button type="button" key={pane.paneId}>{pane.paneId}</button>}
    />,
  );
  return { onOpen, onShowSpaces, field: screen.getByRole("searchbox") };
}

it("puts pins before requests, new answers, work, recent conversations and terminals", () => {
  const pinned = { ...working, paneId: "pinned" };
  inbox([idle, shell, working, ready, blocked], [pinned]);
  expect(screen.getAllByRole("region").map((section) => within(section).getByRole("button").textContent))
    .toEqual(["pinned", blocked.paneId, "b", working.paneId, "a", shell.paneId]);
  expect(screen.getByRole("heading", { level: 1 })).toHaveAttribute("id", "summary");
});

it("finds across fields and accents, opens one match only, and clears without losing focus", async () => {
  const { onOpen, field } = inbox([working, shell], [blocked]);
  await userEvent.type(field, "  INICIO    revisao {Enter}");
  expect(onOpen).toHaveBeenCalledWith(blocked);
  expect(screen.getAllByRole("region")).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: "Clear text" }));
  expect(field).toHaveFocus();
  await userEvent.type(field, "pastor{Enter}");
  expect(onOpen).toHaveBeenCalledTimes(1);
  await userEvent.type(field, " laptop codex{Enter}");
  expect(onOpen).toHaveBeenLastCalledWith(working);
  expect(onOpen).toHaveBeenCalledTimes(2);
  await userEvent.keyboard("{Escape}");
  expect(field).toHaveValue("");
  expect(screen.getAllByRole("region")).toHaveLength(3);
});

it("never opens on an empty, stale or composing query", async () => {
  const { field, onOpen } = inbox([{ ...working, terminalTitle: "expired", terminalTitleStale: true }]);
  await userEvent.type(field, "{Enter}expired{Enter}");
  expect(screen.getByRole("status")).toHaveTextContent("No matches");
  await userEvent.type(field, "{Escape}mobile");
  fireEvent.keyDown(field, { key: "Enter", isComposing: true });
  expect(onOpen).not.toHaveBeenCalled();
});

it("uses the most recent activity first within Recent, without mutating the caller's rows", () => {
  const newer = { ...idle, paneId: "new", lastSeenAt: 50 };
  const panes = [idle, newer];
  inbox(panes);
  expect(screen.getAllByRole("button")[0]).toHaveTextContent("new");
  expect(panes[0]).toBe(idle);
});

it("offers the workspace filters when all groups are hidden", async () => {
  const { onShowSpaces } = inbox([], [], true);
  await userEvent.click(screen.getByRole("button", { name: "Dashboard" }));
  expect(onShowSpaces).toHaveBeenCalledOnce();
});

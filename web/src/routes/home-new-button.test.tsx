import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";

import { CrewProvider } from "@/components/crew-provider";
import { __resetOperatorCommands } from "@/lib/operator-config";
import { ROOT_ROUTE_ID, type HomeData } from "@/lib/loaders";
import { clearStatus } from "@/lib/status";
import type { MuxCapability, MuxConfig } from "@/lib/types";
import { fixtureAgents, fixtureShellPanes, fixtureTabs, fixtureWorkspaces } from "@/test/handlers";
import { withHeaderHost } from "@/test/header-host";
import { server } from "@/test/setup";
import { HomeRoute } from "./home";

// The home dock is outside the scroller so its New action cannot overlap a pane.
vi.mock("@/hooks/use-loading-stalled", () => ({ useLoadingStalled: () => false }));
const keyboard = vi.hoisted(() => ({ open: false }));
vi.mock("@/hooks/use-keyboard", () => ({ useKeyboardOpen: () => keyboard.open }));

const REFUSAL = "Saved copy. Reconnect to make changes.";

function homeData(over: Partial<HomeData> = {}): HomeData {
  return {
    bridge: "connected",
    device: undefined,
    agents: fixtureAgents,
    shellPanes: fixtureShellPanes,
    workspaces: fixtureWorkspaces,
    tabs: fixtureTabs,
    sessions: [],
    servers: [],
    ts: 0,
    scope: {},
    viewAll: false,
    snoozedUntil: null,
    update: undefined,
    error: false,
    authError: false,
    ...over,
  };
}

function renderHome(data: HomeData, entry = "/") {
  const router = createMemoryRouter(
    [
      {
        id: ROOT_ROUTE_ID,
        path: "/",
        loader: () => data,
        element: withHeaderHost(
          <CrewProvider servers={data.servers} sessions={data.sessions} ts={data.ts} pollMs={1500}>
            <HomeRoute />
          </CrewProvider>,
        ),
      },
      { path: "/new", element: <div data-testid="new-page" /> },
      { path: "/pane/:paneId", element: <div data-testid="pane" /> },
    ],
    { initialEntries: [entry] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

/** Serve an `/api/config` whose mux block declares exactly `capabilities`. */
function declares(capabilities: Partial<Record<MuxCapability, boolean>>): void {
  const mux: MuxConfig = { name: "reference", capabilities, unsupportedKeys: [], notes: {} };
  server.use(http.get("/api/config", () => HttpResponse.json({ push: false, vapidPublicKey: "", mux })));
}

const newButton = () => document.querySelector<HTMLButtonElement>('[data-slot="new-button"]');
/** The fixed toast dock: the portalled status layer. */
const toastDock = () =>
  [...document.body.querySelectorAll<HTMLElement>("div.fixed")].find((el) => el.className.includes("z-40"));

afterEach(() => {
  cleanup();
  clearStatus();
  keyboard.open = false;
  localStorage.clear();
  __resetOperatorCommands();
});

describe("the New button in the home dock", () => {
  it("keeps its name and position outside the scrolling list", async () => {
    renderHome(homeData());
    const button = await screen.findByRole("button", { name: "New" });
    const scroller = document.querySelector<HTMLElement>("div.overflow-y-auto")!;
    expect(button).toBe(newButton());
    expect(button.closest('[data-slot="home-dock"]')).not.toBeNull();
    expect(scroller).not.toContainElement(button);
    scroller.scrollTop = 200;
    fireEvent.scroll(scroller);
    expect(newButton()).toBe(button);
    expect(button).toHaveAccessibleName("New");
    expect(button).not.toHaveAttribute("data-collapsed");
  });

  it("goes to the New page: a push to /new that remembers the dashboard it came from", async () => {
    const router = renderHome(homeData());
    await userEvent.click(await screen.findByRole("button", { name: "New" }));
    await screen.findByTestId("new-page");
    expect(router.state.location.pathname).toBe("/new");
    expect(router.state.location.search).toBe("");
    expect(router.state.location.state).toEqual({ from: "/" });
  });

  it("carries the machine the view shows, so the page opens on it", async () => {
    const router = renderHome(homeData({ scope: { host: "mini" } }), "/?h=mini");
    await userEvent.click(await screen.findByRole("button", { name: "New" }));
    await screen.findByTestId("new-page");
    expect(router.state.location.pathname + router.state.location.search).toBe("/new?machine=mini");
    expect(router.state.location.state).toEqual({ from: "/?h=mini" });
  });

  it("the Spaces list's folder button goes to the same page", async () => {
    const router = renderHome(homeData());
    await screen.findByRole("button", { name: "New" });
    await userEvent.click(screen.getByRole("button", { name: /^Dashboard/ }));
    await userEvent.click(screen.getByRole("button", { name: /new space/i }));
    await screen.findByTestId("new-page");
    expect(router.state.location.pathname).toBe("/new");
  });

  it("an empty dashboard shows the large first-agent card, which goes to the same page", async () => {
    const router = renderHome(homeData({ agents: [], shellPanes: [] }));
    await userEvent.click(await screen.findByRole("button", { name: /Start your first agent/ }));
    await screen.findByTestId("new-page");
    expect(router.state.location.pathname).toBe("/new");
  });

  it("is not drawn when nothing can be created: no createSpace and no launchers", async () => {
    declares({ createSpace: false });
    renderHome(homeData());
    await screen.findByRole("searchbox");
    // The capability read is async; give it a turn, then it must still be absent.
    await waitFor(() => expect(newButton()).toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(newButton()).toBeNull();
  });

  it("keeps the create entry in the same dock on Agents, Files and Dashboard", async () => {
    renderHome(homeData());
    await screen.findByRole("button", { name: "New" });
    const button = newButton();
    await userEvent.click(screen.getByRole("button", { name: "Files" }));
    expect(newButton()).toBe(button);
    // The toast lift and the stamp's air follow the button, so a hidden one leaves both as they were.
    expect(toastDock()?.className).toContain("bottom-[calc(3.5rem+1px)]");
    expect(document.querySelector('[class*="pb-20"]')).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Dashboard/ }));
    await waitFor(() => expect(newButton()).not.toBeNull());
  });

  it("is not drawn on a device that may not write", async () => {
    renderHome(homeData({ device: { enforced: true, device: "d1", authorized: false } }));
    await screen.findByRole("searchbox");
    expect(newButton()).toBeNull();
  });

  it("steps aside while any sheet is open, and comes back when it closes", async () => {
    renderHome(homeData());
    await screen.findByRole("button", { name: "New" });
    // A row's hold opens the pane actions sheet, the app's one floating layer.
    const section = screen.getByRole("button", { name: /claude logo/ }).closest("section")!;
    fireEvent.contextMenu(within(section.querySelector<HTMLElement>('[data-slot="list-group"]')!).getAllByRole("button")[0]!);
    await screen.findByRole("dialog");
    expect(newButton()).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    await waitFor(() => expect(newButton()).not.toBeNull());
  });

  it("steps aside while the on-screen keyboard is up", async () => {
    keyboard.open = true;
    renderHome(homeData());
    await screen.findByRole("searchbox");
    expect(newButton()).toBeNull();
  });

  it("stays drawn on a saved copy and refuses on the tap: no navigation, the floating status says why", async () => {
    const router = renderHome(homeData({ stale: true }));
    await userEvent.click(await screen.findByRole("button", { name: "New" }));
    expect(await screen.findByText(REFUSAL)).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("the toast dock beside the New button", () => {
  it("clears the whole dock with one offset", async () => {
    renderHome(homeData());
    await screen.findByRole("button", { name: "New" });
    expect(toastDock()?.className).toContain("bottom-[calc(3.5rem+1px)]");
    expect(newButton()?.closest('[data-slot="home-dock"]')?.className).toContain("safe-area-inset-bottom");
  });

  it("keeps the footer-only lift when no button is offered", async () => {
    renderHome(homeData({ device: { enforced: true, device: "d1", authorized: false } }));
    await screen.findByRole("searchbox");
    expect(toastDock()?.className).toContain("bottom-[calc(3.5rem+1px)]");
    expect(toastDock()?.className).not.toContain("3.5rem+1px+1rem");
  });

  it("gives the last row room to scroll clear of the button", async () => {
    renderHome(homeData());
    await screen.findByRole("button", { name: "New" });
    expect(document.querySelector('[class*="pb-20"]')).toBeNull();
    expect(document.querySelector('[data-slot="home-dock"]')).toHaveClass("shrink-0");
  });
});

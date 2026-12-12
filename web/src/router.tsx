import { createBrowserRouter, replace } from "react-router";

import { basePath } from "@/lib/base-path";
import { startBrowserHandoff } from "@/lib/browser-handoff";
import { pendingWipe } from "@/lib/wipe-resume";
import { pairLandingPath } from "@/lib/nav";
import { listenForInAppOpen, markBooted, openPendingTarget, probeStandalone, seedColdEntry, type OpenGate } from "@/lib/nav-entry";
import { isReloadInFlight } from "@/lib/pwa";
import { UPDATE_MODE_HOLD, isReloadHeldBy, subscribeReloadHeld } from "@/lib/reload-guard";

import { BootSplash, RootError, RootLayout } from "@/routes/root";
import { HomeRoute } from "@/routes/home";
import { loadDetailRoute } from "@/lib/detail-route";
import {
  devicesLoader,
  historyLoader,
  crewLoader,
  machinesListLoader,
  machinesLoader,
  rootLoader,
  paneLoader,
  PANE_ROUTE_ID,
  ROOT_ROUTE_ID,
} from "@/lib/loaders";

// We don't use React Router's view transitions (the glides start their own, by hand, and never
// touch this map: lib/glide.ts). React Router persists an "applied view transitions" map to
// sessionStorage ("remix-router-transitions") and replays a phantom same-location transition on every
// revalidation for any path it once saw a `viewTransition: true` navigation from. A device that ran an
// older Pastor build (which did use them) can carry a stale entry that fires
// document.startViewTransition on every poll. Clear it on boot — our code never repopulates it. The
// `:root { view-transition-name: none }` in index.css is the belt to this: even a stray transition
// then captures nothing, so there's no visible flicker regardless of this key's name.
try {
  sessionStorage.removeItem("remix-router-transitions");
} catch {
  // sessionStorage access can throw in locked-down / private contexts — ignore.
}

const connecting = startBrowserHandoff(pendingWipe);

// A cold deep link gets its parents put behind it BEFORE the router reads the entry it boots on, so
// the phone's first edge swipe goes up one level instead of doing nothing (ADR 0067, lib/nav-entry).
seedColdEntry({
  location: window.location,
  history: window.history,
  sessionStorage: safeSessionStorage(),
  standalone: probeStandalone,
});

function safeSessionStorage(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

// Created once at module scope so the idle-lock in App can unmount/remount RouterProvider without
// losing the current location (the router instance retains it; loaders re-run fresh on remount).
export const router = createBrowserRouter([
  {
    id: ROOT_ROUTE_ID,
    path: "/",
    // Both an incoming link and a new installation land on the home route. Only its first
    // snapshot needs to wait for the credential. Keep normal startup synchronous.
    loader: connecting ? async (args) => { await connecting; return rootLoader(args); } : rootLoader,
    element: <RootLayout />,
    // Catches render-phase errors and loader throws (e.g. a missing :paneId) so a component bug
    // shows a recoverable screen instead of React Router's blank default.
    errorElement: <RootError />,
    HydrateFallback: BootSplash,
    // Keep loaders static. A deep link can read its data and fetch its component in
    // parallel, and the inbox never evaluates the terminal, editor or settings code.
    children: [
      { index: true, element: <HomeRoute /> },
      { path: "space/:spaceId", lazy: { Component: async () => (await import("@/routes/space")).SpaceRoute } },
      // The New page (M48), a page since 1.19.0 and a bottom sheet before. No loader: it reads the root
      // snapshot (for a pane's folder and branch) and asks the chosen machine's bridge for its own lists.
      // Where it was opened from rides in the query (`?machine=`, `?pane=`, `?s=`), so a reload keeps it.
      { path: "new", lazy: { Component: async () => (await import("@/routes/new")).NewRoute } },
      // "Add your own" (ADR 0094): a page below New, for a launcher this phone adds on one machine.
      { path: "new/add", lazy: { Component: async () => (await import("@/routes/new-add")).NewAddRoute } },
      // Settings is an INDEX of four sections (routes/settings.tsx). Its only loader is the pairing
      // forward: the QR `pastor pair` prints still names `/settings?pair=<code>`, and the form now
      // lives on System. `replace`, as for `/pack` below, so Back does not land on the index and
      // bounce forward again. No `pair`, no redirect, and the registry stays on System's loader.
      {
        path: "settings",
        loader: ({ request }) => {
          const target = pairLandingPath(new URL(request.url).search);
          return target === null ? null : replace(target);
        },
        lazy: { Component: async () => (await import("@/routes/settings")).SettingsRoute },
      },
      { path: "settings/appearance", lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsAppearanceRoute } },
      { path: "settings/device", lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsDeviceRoute } },
      { path: "settings/voice", lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsVoiceRoute } },
      // Two pages below Voice: the host's option for every device, and the Whistle model's copies.
      { path: "settings/voice/host", lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsVoiceHostRoute } },
      { path: "settings/voice/model", lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsVoiceModelRoute } },
      { path: "settings/alerts", lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsAlertsRoute } },
      // The fifth section. It is routable whether or not the index offers a row for it — a page
      // reachable only by URL is the ordinary case for a section that comes and goes, and it is
      // what an operator who bookmarked it gets after the last experiment graduates: an empty page
      // rather than a 404.
      { path: "settings/experiments", lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsExperimentsRoute } },
      // The System section carries the paired-device registry, so it gets the loader Settings used
      // to hold — a revoke or a pair is then the app's standard mutation shape (api call →
      // revalidate), with no second data path.
      { path: "settings/system", loader: devicesLoader, lazy: { Component: async () => (await import("@/routes/settings-sections")).SettingsSystemRoute } },
      // The Updates page, a sibling of settings and crew. No loader of its own: everything on it is
      // either the snapshot (root loader) or the card's own read of /api/update/check. It is
      // deliberately ON the poll loop for `crew`'s stated reason — a run in progress and a member
      // going quiet are exactly what this page exists to show without a reload.
      { path: "settings/updates", lazy: { Component: async () => (await import("@/routes/updates")).UpdatesRoute } },
      // The crew census, likewise on its own loader — and deliberately ON the poll loop: the payload
      // is one small object per machine, and the whole point of the page is that a member going
      // quiet shows up here without the operator reloading. (History opts out; this one wants in.)
      { path: "crew", loader: crewLoader, lazy: { Component: async () => (await import("@/routes/crew")).CrewRoute } },
      // The machines list and one machine's page. Both read the census through the same loader and
      // both stay ON the poll loop: a value moving and an alert firing should show without a reload.
      // The detail page's history is its own timed read (hooks/use-machine-history.ts), because every
      // active loader is refetched on each tick and 1440 points a tick would be pure waste.
      { path: "machines", loader: machinesListLoader, lazy: { Component: async () => (await import("@/routes/machines")).MachinesRoute } },
      { path: "machines/:id", loader: machinesLoader, lazy: { Component: async () => (await import("@/routes/machine")).MachineRoute } },
      // The path was `crew` until 1.7.0 (M24 renamed the word a person reads). The service worker
      // caches the app shell, so a client sitting on /crew when the new bundle arrives, a bookmark
      // and an installed PWA's start URL all still ask for the old spelling. `replace` rather than
      // a push, so Back does not bounce the operator between the two names. The query string rides
      // along, because the scope (`?h=`) is what makes "back" return to the right machine.
      {
        path: "pack",
        loader: ({ request }) => replace(`/crew${new URL(request.url).search}`),
      },
      // Named, so RootLayout can ask for THIS route's data by id (react-router hands back undefined
      // whenever it isn't the active route) — see the "last seen" note there.
      { id: PANE_ROUTE_ID, path: "pane/:paneId", loader: paneLoader, lazy: { Component: loadDetailRoute } },
      {
        path: "pane/:paneId/history",
        loader: historyLoader,
        lazy: { Component: async () => (await import("@/routes/history")).HistoryRoute },
        // Opt OUT of the poll loop. revalidate() re-runs every active loader, and a transcript can be
        // hundreds of turns — re-pulling it every 1.5s would be pure waste, and it would fight the
        // view's own "load older" paging by resetting the page under it. History is fetched on
        // navigation; the view pages back through it with direct api calls.
        shouldRevalidate: () => false,
      },
      {
        // The Changes view (ADR 0065). No loader: the view reads the list and an open file's diff
        // itself, on open, on its own 5 s beat while visible and on its refresh button, so the poll
        // loop's revalidate() fetches nothing for it. `shouldRevalidate` states the same opt-out as
        // History's, should a loader ever be added.
        // `/*` so the commit view below the list (`changes/commit`, ADR 0065) is the same route
        // and the same mounted component: the list keeps its state under the commit. A folder or a
        // file of the folder tree (`changes/files`, ADR 0083) is matched here too, the same screen.
        path: "pane/:paneId/changes/*",
        lazy: { Component: async () => (await import("@/routes/changes")).ChangesRoute },
        shouldRevalidate: () => false,
      },
      {
        // The same view asked by workspace: every pane of a space shows one list (ADR 0065), and
        // this form lets a dashboard entry open it without naming a pane. Host-aware through the
        // scope query like every other route.
        path: "space/:spaceId/changes/*",
        lazy: { Component: async () => (await import("@/routes/changes")).ChangesRoute },
        shouldRevalidate: () => false,
      },
    ],
  },
], {
  // The mount the bridge served this document under (ADR 0052): `/` at the root, `/pastor/` behind
  // a proxy that gives Pastor a path. Every route path above stays root-relative; the router puts
  // the mount in front of them and takes it off what it reads from the address bar.
  basename: basePath(),
});

// This tab has booted: a later fresh entry in it is a reload (iOS evicting the installed app drops
// `history.state`), never a cold start to seed (ADR 0067).
markBooted(safeSessionStorage());

// A notification tapped while the app is on screen opens its pane in THIS router, as a push from
// wherever the operator was (ADR 0067). The service worker asks and waits for the answer; an app
// that does not answer gets the old full-document navigate. While update mode holds the reload, or
// a reload is already on its way, the target waits in sessionStorage for the fresh page, which opens
// it right here at boot.
const openGate: OpenGate = {
  busy: () => isReloadHeldBy(UPDATE_MODE_HOLD) || isReloadInFlight(),
  subscribe: subscribeReloadHeld,
  storage: safeSessionStorage(),
};
openPendingTarget(router, openGate);
listenForInAppOpen(router, openGate);

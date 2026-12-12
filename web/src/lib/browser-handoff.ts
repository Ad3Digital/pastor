import { claimHandoff, issueHandoff } from "./api";
import { basePath } from "./base-path";
import { probeInstalledApple } from "./install";
import { getDeviceToken, rememberPairingExpiry, setDeviceToken } from "./pairing";
import { markTourSeen } from "./tour";
import { clearLastWipe } from "./wipe";

const PROOF = /^[A-Za-z0-9_-]{43}$/;
const FRAGMENT = "#pastor-link=";
// A distinct query forces a document navigation even when Safari is already displaying "/".
const ARRIVAL = "?connect=1";

export async function newBrowserLink(): Promise<string> {
  const { ticket } = await issueHandoff("browser");
  if (!ticket || !PROOF.test(ticket)) throw new Error("Missing browser handoff");
  return location.origin + basePath() + ARRIVAL + FRAGMENT + ticket;
}

export function ticketFromLink(raw: string): string | null {
  try {
    const url = new URL(raw.trim());
    if (url.origin !== location.origin || url.pathname !== basePath() || url.search !== ARRIVAL ||
      url.username || url.password || !url.hash.startsWith(FRAGMENT)) return null;
    const ticket = url.hash.slice(FRAGMENT.length);
    return PROOF.test(ticket) ? ticket : null;
  } catch {
    return null;
  }
}

/** null asks for the install cookie. Never accept a different site's pasted link or a CLI code. */
export async function connectBrowser(ticket: string | null): Promise<boolean> {
  if (getDeviceToken() || (ticket !== null && !PROOF.test(ticket))) return false;
  const { token, expiresAt } = await claimHandoff(ticket);
  // Another tab could have completed pairing in the meantime.
  if (!PROOF.test(token) || getDeviceToken()) return false;
  setDeviceToken(token);
  if (getDeviceToken() !== token) return false;
  rememberPairingExpiry(expiresAt);
  clearLastWipe();
  // The same phone has already gone through onboarding in its paired browser. Reopening
  // the full-screen tour here would cover the instructions for adding the new icon.
  markTourSeen();
  return true;
}

type Arrival = "connected" | "current" | "failed";
let arrival: Arrival | null = null;

export function handoffNotice(): Arrival | null {
  return arrival;
}

export function dismissHandoffNotice(): void {
  arrival = null;
}

// Run before the router records a location or starts a loader. Never let a ticket reach the
// navigation stack, sessionStorage, a poll or a pair code field. Ordinary opens do no network I/O.
export function startBrowserHandoff(pendingWipe: Promise<unknown> | null): Promise<void> | null {
  const viaLink = location.hash.startsWith(FRAGMENT);
  const ticket = viaLink ? ticketFromLink(location.href) : null;
  if (viaLink) {
    try {
      history.replaceState(history.state, "", basePath());
    } catch {
      location.replace(basePath());
      return null;
    }
    if (!ticket) {
      arrival = "failed";
      return null;
    }
  } else if (location.pathname !== basePath() || !probeInstalledApple() || getDeviceToken() ||
    new URLSearchParams(location.search).has("pair")) {
    return null;
  }

  return (async () => {
    try {
      if (pendingWipe) await pendingWipe;
      if (getDeviceToken()) {
        if (viaLink) arrival = "current";
        return;
      }
      const ok = await connectBrowser(ticket);
      if (viaLink) arrival = ok ? "connected" : "failed";
    } catch {
      // A newly installed app may have no copied cookie. The ordinary pairing flow stays usable.
      if (viaLink) arrival = "failed";
    }
  })();
}

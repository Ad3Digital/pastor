import { useSyncExternalStore } from "react";

// The PWA install offer, held for the moment the operator asks for it.
//
// Chromium fires ONE `beforeinstallprompt` per page when the app is installable and not yet
// installed. Left alone, it becomes the browser's own mini-infobar at a moment nobody chose;
// captured, it becomes a button on the Settings page. This module is that capture: it prevents the
// default, keeps the event, and exposes "is an offer on the table" as a subscribable fact. The
// listener hangs off the module's import (main.tsx pulls it in), because the event fires early and
// a component-mounted listener would usually be too late to hear it.
//
// A missing offer alone cannot tell us if an app is installed. Mobile tabs can still install
// through the browser menu. Track completion separately so the guide goes away on installation.
//
// The event is SINGLE-USE by contract (`prompt()` rejects the second time), so `promptInstall`
// takes it off the table before calling it — a dismissal is the operator's answer, not an invitation
// to re-ask, and the browser re-fires the event on a later visit anyway.

/** The two members Chromium's nonstandard event adds to `Event`. Never constructed here. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

/** True for the browser's install-offer event. A structural check, not a cast: the event type is
 *  nonstandard, so the shape is the only thing there is to trust. */
function isInstallPrompt(e: Event): e is InstallPromptEvent {
  return "prompt" in e && "userChoice" in e;
}

let offer: InstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    if (!isInstallPrompt(e)) return;
    e.preventDefault();
    installed = false;
    offer = e;
    emit();
  });
  // Installed through ANY path while the page is open — the button, the browser's own menu — the
  // offer is spent either way.
  window.addEventListener("appinstalled", () => {
    offer = null;
    installed = true;
    emit();
  });
}

export function useInstallState() {
  return useSyncExternalStore(subscribe, () => installed ? "installed" : offer ? "offered" : "idle", () => "idle");
}

export function useInstallOffer(): boolean {
  return useInstallState() === "offered";
}

/** Show the browser's install dialog and spend the offer. A no-op when none is held. */
export async function promptInstall(): Promise<void> {
  const held = offer;
  if (held === null) return;
  offer = null;
  emit();
  try {
    await held.prompt();
  } catch {
    // Spent, or the browser refused the moment (not a user gesture, dialog already up). The next
    // visit gets a fresh event; there is nothing useful to surface from here.
  }
}

/** Test-only: drop a held offer so cases start equal. */
export function __resetInstall(): void {
  offer = null;
  installed = false;
  emit();
}

/**
 * True when this browser installs ONLY through the share sheet: an Apple touch device (iPhone or
 * iPad — iPadOS reports its platform as "MacIntel", so the touch half is what separates it from a
 * desktop Mac, same reasoning as `inputFocusZoomsPage`) running in an ordinary browser tab. Chromium's
 * offer never fires there, so without this fact the Settings card has nothing to say to exactly the
 * people with the least-known install path. Pure, with the facts passed in, so both branches are
 * testable in jsdom — which reports no touch points and would otherwise only exercise one.
 */
export function installsViaShareSheet(touch: boolean, apple: boolean, standalone: boolean): boolean {
  return touch && apple && !standalone;
}

/**
 * The browser's own answers for {@link installsViaShareSheet}. Probed at call time but stable for
 * the page's whole life: a share-sheet install launches a NEW standalone context rather than
 * changing this one, so there is no event to subscribe to and nothing to re-check.
 */
export function probeShareSheetInstall(): boolean {
  return appleTouchDevice() && !isStandalone();
}

export function probeInstalledApple(): boolean {
  return appleTouchDevice() && isStandalone();
}

function appleTouchDevice(): boolean {
  if (typeof navigator === "undefined" || typeof window === "undefined") return false;
  if (window.isSecureContext === false) return false;
  // Some privacy settings mask the touch count. An explicit iOS identity
  // suffices, while iPadOS in desktop mode still needs the Mac + touch check.
  const identity = `${navigator.platform} ${navigator.userAgent}`;
  const handheld = /iPhone|iPad|iPod/.test(identity);
  const touch = handheld || navigator.maxTouchPoints > 0;
  const apple = handheld || /Mac/.test(identity);
  return touch && apple;
}

function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches === true ||
    ("standalone" in navigator && navigator.standalone === true);
}

export function probeAndroidInstall(): boolean {
  return typeof window !== "undefined" && window.isSecureContext !== false &&
    /Android/i.test(navigator.userAgent) && !isStandalone();
}

import { expect, test, type Page } from "@playwright/test";

import { pt } from "@/lib/i18n/messages/pt";
import { fixtureSnapshot } from "@/test/handlers";
import { fill, installApiStub, pinLocale } from "./fixtures/api";

test.beforeEach(async ({ page }) => {
  await installApiStub(page);
  await pinLocale(page, "pt");
});

// Keep the installed-app and ordinary-tab cases deterministic across both
// engines. No browser vendor or other subscriber receives a test message.
async function simulateDevice(page: Page, device: "installed" | "tab" | "blocked" | "unsupported") {
  await page.addInitScript((mode) => {
    const apple = mode === "installed" || mode === "tab";
    Object.defineProperties(navigator, {
      platform: { value: apple ? "iPhone" : "Linux armv8l" },
      maxTouchPoints: { value: mode === "tab" ? 0 : 5 },
      userAgent: { value: apple ? "Mobile iPhone Safari" : "Android Chrome" },
      standalone: { value: mode === "installed" },
    });
    const log = sessionStorage;
    const record = (value: string) => {
      log.setItem("events", (log.getItem("events") ?? "") + value + " ");
    };
    const notifications = {
      permission: mode === "blocked" ? "denied" : "default",
      requestPermission: async () => {
        record("permission");
        notifications.permission = "granted";
        return "granted";
      },
    };
    Object.defineProperty(window, "Notification", { value: notifications });
    Object.defineProperty(window, "PushManager", {
      value: mode === "tab" || mode === "unsupported" ? undefined : Object,
    });
    let active = false;
    const subscription = {
      endpoint: "https://push.example.test/device",
      options: { applicationServerKey: new ArrayBuffer(0) },
      toJSON: () => ({ endpoint: subscription.endpoint, keys: { p256dh: "public", auth: "test" } }),
      unsubscribe: async () => {
        active = false;
        record("unsubscribe");
        return true;
      },
    };
    const reg = Object.assign(new EventTarget(), {
      active: { postMessage: () => undefined },
      update: async () => undefined,
      pushManager: {
        getSubscription: async () => active ? subscription : null,
        subscribe: async (options: { applicationServerKey: Uint8Array; userVisibleOnly: boolean }) => {
          if (!options.userVisibleOnly) throw new Error("Visible notifications required");
          subscription.options.applicationServerKey = options.applicationServerKey.slice().buffer;
          active = true;
          record("subscribe");
          return subscription;
        },
      },
      showNotification: async (title: string, details: NotificationOptions) => {
        sessionStorage.setItem("notification", JSON.stringify({ title, details }));
        record("preview");
      },
    });
    Object.defineProperty(navigator, "serviceWorker", {
      value: Object.assign(new EventTarget(), {
        controller: null,
        register: async () => reg,
        getRegistration: async () => reg,
        ready: Promise.resolve(reg),
      }),
    });
  }, device);
}

test.describe("device alerts", () => {
  test.use({ serviceWorkers: "block" });

  test("an iPhone tab hands Safari the entry URL and leaves pairing and chat state behind", async ({ page }) => {
    await simulateDevice(page, "tab");
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async (value: string) => sessionStorage.setItem("copied", value),
      } });
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/settings/alerts?example=private#discard");
    await expect(page.getByText(pt["settings.install.iosShare"])).toBeVisible();
    await page.getByRole("button", { name: pt["settings.install.copySafari"] }).tap();
    await expect(page.getByText(pt["status.detail.copied"], { exact: true })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("copied"))).toBe(new URL("/", page.url()).href);
    expect(await page.evaluate(() => sessionStorage.getItem("events"))).toBeNull();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test("when copying is blocked the iPhone guide offers the clean address for manual selection", async ({ page }) => {
    await simulateDevice(page, "tab");
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", { value: {
        writeText: async () => { throw new Error("blocked"); },
      } });
    });
    await page.goto("/settings");
    await page.getByText(pt["settings.install.title"], { exact: true }).tap();
    await page.getByRole("button", { name: pt["settings.install.copySafari"] }).tap();
    await expect(page.getByText(new URL("/", page.url()).href, { exact: true })).toBeVisible();
    await expect(page.getByText(pt["settings.install.iosOpen"])).toBeVisible();
  });

  test("Android tabs offer menu instructions, a native install when available and no prompt after installation", async ({ page }) => {
    await simulateDevice(page, "unsupported");
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/settings");
    const title = page.getByText(pt["settings.install.title"], { exact: true });
    await title.tap();
    await expect(page.getByText(pt["settings.install.normalTab"])).toBeVisible();
    await expect(page.getByText(pt["settings.install.androidBrave"])).toBeVisible();
    await expect(page.getByText(pt["settings.install.androidChrome"])).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.evaluate(() => {
      window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), {
        prompt: async () => { sessionStorage.setItem("prompted", "yes"); },
        userChoice: Promise.resolve({ outcome: "accepted" }),
      }));
    });
    const install = page.getByRole("button", { name: pt["settings.install.button"], exact: true });
    await expect(install).toBeVisible();
    await expect(page.getByText(pt["settings.install.androidBrave"])).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem("prompted"))).toBeNull();
    await install.tap();
    expect(await page.evaluate(() => sessionStorage.getItem("prompted"))).toBe("yes");
    await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
    await expect(title).toHaveCount(0);
    expect(await page.evaluate(() => sessionStorage.getItem("events"))).toBeNull();
  });

  test("an unsupported browser still shows a translated alert when the agent finishes", async ({ page }) => {
    await simulateDevice(page, "unsupported");
    let finished = false;
    await page.route(/\/api\/snapshot/, (route) => route.fulfill({ json: {
      ...fixtureSnapshot,
      agents: fixtureSnapshot.agents.map((agent) =>
        finished && agent.agent === "codex" ? Object.assign({}, agent, { status: "done" }) : agent),
    } }));
    await page.goto("/");
    await expect(page.getByRole("searchbox", { name: pt["home.inbox.find"] })).toBeVisible();
    const message = fill(pt["pushTitle.agent.done"], { agent: "codex" }) + " · pastor";
    await expect(page.getByText(message, { exact: true })).toHaveCount(0);
    finished = true;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("events"))).toBeNull();
  });

  test("one tap opts in, the test stays on this phone, and switching off works", async ({ page }) => {
    await simulateDevice(page, "installed");
    const apiPosts: string[] = [];
    const key = Uint8Array.from({ length: 65 }, (_, i) => i === 0 ? 4 : 1);
    await page.route("**/api/config", (route) => route.fulfill({
      json: { push: true, vapidPublicKey: Buffer.from(key).toString("base64url") },
    }));
    await page.route("**/api/subscribe", (route) => {
      apiPosts.push(route.request().postData() ?? "");
      return route.fulfill({ status: 204 });
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto("/");
    const bell = page.getByRole("button", { name: pt["settings.section.alerts.title"], exact: true });
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page).toHaveURL(/\/settings\/alerts/);
    await expect(page.getByText(pt["settings.install.title"], { exact: true })).toHaveCount(0);
    const toggle = page.getByRole("switch", { name: pt["settings.push.title"] });
    const events = () => page.evaluate(() => sessionStorage.getItem("events"));
    await expect(toggle).toBeEnabled();
    expect(await events()).toBeNull();
    await toggle.click();
    await expect(toggle).toBeChecked();
    expect(await events()).toBe("permission subscribe ");
    expect(apiPosts[0]).toContain("https://push.example.test/device");
    const preview = page.getByRole("button", { name: pt["settings.push.test"] });
    await preview.click();
    await expect(page.getByText(pt["settings.push.sent"])).toBeVisible();
    expect(await page.evaluate(() => sessionStorage.getItem("notification"))).toContain(pt["settings.push.testBody"]);
    await toggle.click();
    await expect(preview).toHaveCount(0);
    expect(await events()).toBe("permission subscribe preview unsubscribe ");
    expect(apiPosts).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  for (const [mode, key] of [
    ["tab", "settings.install.iosHint"],
    ["blocked", "settings.push.availability.denied"],
    ["unsupported", "settings.push.availability.unsupported"],
  ] as const) {
    test(mode + " explains what to do without prompting", async ({ page }) => {
      await simulateDevice(page, mode);
      await page.goto("/settings/alerts");
      await expect(page.getByText(pt[key], { exact: true })).toBeVisible();
      await expect(page.getByRole("switch", { name: pt["settings.push.title"] })).toBeDisabled();
      expect(await page.evaluate(() => sessionStorage.getItem("events"))).toBeNull();
    });
  }
});

// Exercise the real compiled worker with a locally injected event. The headless
// shell denies notifications even after a grant. In that case capture the OS
// call at the boundary. Full browsers also have to accept the display call.
test("the installed worker presents a visible push and preserves the conversation target", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "Local push injection requires the Chromium DevTools protocol.");
  const context = page.context();
  await context.grantPermissions(["notifications"]);
  const cdp = await context.newCDPSession(page);
  let registrationId: string | undefined;
  cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
    for (const reg of registrations) {
      if (!reg.isDeleted && reg.scopeURL === new URL("/", page.url()).href) registrationId = reg.registrationId;
    }
  });
  await cdp.send("ServiceWorker.enable");
  await page.goto("/");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await expect.poll(() => registrationId).toBeTruthy();
  const worker = context.serviceWorkers().find((w) => new URL(w.url()).pathname === "/sw.js");
  if (!worker) throw new Error("Missing Pastor service worker");
  const shown = await worker.evaluateHandle(() => {
    const display = ServiceWorkerRegistration.prototype.showNotification;
    const calls: { title: string; body?: string; data: unknown; tag?: string }[] = [];
    ServiceWorkerRegistration.prototype.showNotification = async function (title, options) {
      if (Notification.permission === "granted") await display.call(this, title, options);
      calls.push({ title, body: options?.body, data: options?.data, tag: options?.tag });
    };
    return calls;
  });
  const data = { paneId: "w2:p1" };
  const tag = "next-visibility";
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin: new URL(page.url()).origin, registrationId: registrationId!,
    data: JSON.stringify({ title: "Pastor Next", body: "Mensagem de teste", tag, mustDisplay: true, data }),
  });
  await expect.poll(() => shown.jsonValue()).toEqual([
    { title: "Pastor Next", body: "Mensagem de teste", data, tag },
  ]);
});

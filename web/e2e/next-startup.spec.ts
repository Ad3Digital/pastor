import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync } from "node:zlib";
import { expect, test } from "@playwright/test";

import { pt } from "@/lib/i18n/messages/pt";
import { holdSwapServer, releaseSwapServer, serveBuild, setFail, SWAP_BASE_URL } from "./fixtures/builds";
import { installApiStub, pinLocale } from "./fixtures/api";

test.beforeEach(async ({ page }) => {
  await installApiStub(page);
  await pinLocale(page, "pt");
});

test("the compressed build contains the final lazy-import paths, byte for byte", () => {
  const dir = fileURLToPath(new URL("../dist/assets/", import.meta.url));
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".br"));
  expect(files.some((name) => /^shell-.*\.js\.br$/u.test(name))).toBe(true);
  expect(files.some((name) => name.endsWith(".css.br"))).toBe(true);
  for (const file of files) {
    const plain = readFileSync(join(dir, file.slice(0, -3)));
    const compressed = readFileSync(join(dir, file));
    expect(compressed.length, file).toBeLessThan(plain.length);
    expect(brotliDecompressSync(compressed).equals(plain), file).toBe(true);
  }
});

test.describe("mobile startup", () => {
  test.use({ serviceWorkers: "block" });

  test("the first list skips optional screens and fetches the terminal on demand", async ({ page }) => {
    const scripts = new Set<string>();
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.add(new URL(request.url()).pathname);
    });
    await page.goto("/");
    const row = page.getByRole("main").getByRole("button", { name: /^codex logo codex/iu });
    await expect(row).toBeVisible();
    await expect(page.getByRole("button", { name: pt["nav.settings.aria"] })).toBeVisible();
    expect([...scripts].filter((p) => /^\/assets\/(detail|history|machine|settings|changes|new|syntax)-/u.test(p))).toEqual([]);
    expect([...scripts].filter((p) => p.startsWith("/assets/lang/"))).toEqual([expect.stringMatching(/\/pt-/u)]);
    await row.click();
    await expect(page.getByPlaceholder(pt["composer.placeholder.reply"])).toBeVisible();
    expect([...scripts].some((p) => p.startsWith("/assets/detail-"))).toBe(true);
  });
});

test("the installed app keeps the selected dictionary and opens a cold route when the server goes down", async ({ page }) => {
  test.setTimeout(0);
  const queued = await holdSwapServer();
  test.setTimeout(queued + 30_000);
  try {
    serveBuild("a");
    await page.goto(SWAP_BASE_URL);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(async () => {
      const requests = await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()));
      return requests.flat().map((req) => new URL(req.url).pathname).filter((path) => path.includes("/assets/lang/"));
    }), { timeout: 15_000 }).toEqual([expect.stringMatching(/\/pt-/u)]);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    // Refuse every asset on the server itself. WebKit's browser-wide offline
    // emulation can reject navigations before a service worker ever sees them.
    await page.unrouteAll({ behavior: "wait" });
    setFail({ match: "/", status: 503, times: 200 });
    await page.goto(SWAP_BASE_URL + "/settings");
    await expect(page.getByText(pt["settings.section.voice.title"], { exact: true })).toBeVisible();
  } finally {
    releaseSwapServer();
  }
});

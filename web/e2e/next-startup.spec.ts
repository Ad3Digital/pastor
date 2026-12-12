import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliDecompressSync } from "node:zlib";
import { expect, test } from "@playwright/test";

import { es } from "@/lib/i18n/messages/es";
import { en } from "@/lib/i18n/messages/en";
import { pt } from "@/lib/i18n/messages/pt";
import { holdSwapServer, releaseSwapServer, serveBuild, setFail, SWAP_BASE_URL } from "./fixtures/builds";
import { installApiStub, pinLocale } from "./fixtures/api";

test.beforeEach(async ({ page }) => {
  await installApiStub(page);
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
    await page.addInitScript(() => {
      if (!localStorage.getItem("pastor:locale:v1")) localStorage.setItem("pastor:locale:v1", "pt");
    });
    const scripts = new Set<string>();
    page.on("request", (request) => {
      if (request.resourceType() === "script") scripts.add(new URL(request.url()).pathname);
    });
    await page.goto("/");
    const row = page.getByRole("main").getByRole("button", { name: /^codex logo codex/iu });
    await expect(row).toBeVisible();
    await expect(page.getByRole("button", { name: pt["nav.settings.aria"] })).toBeVisible();
    expect([...scripts].filter((p) => /^\/assets\/(detail|history|machine|settings|changes|new|syntax)-/u.test(p))).toEqual([]);
    const files = readdirSync(fileURLToPath(new URL("../dist/assets/lang/", import.meta.url)));
    const alternatives = files.filter((f) => /^(pt|en)-.*[.]js$/u.test(f));
    expect(alternatives).toHaveLength(1);
    const lazy = alternatives[0]!;
    expect([...scripts].filter((p) => p.startsWith("/assets/lang/"))).toEqual(
      lazy.startsWith("pt-") ? ["/assets/lang/" + lazy] : [],
    );
    await row.click();
    await expect(page.getByPlaceholder(pt["composer.placeholder.reply"])).toBeVisible();
    expect([...scripts].some((p) => p.startsWith("/assets/detail-"))).toBe(true);
    // The other build configuration must honour an English pin just as well.
    await page.evaluate(() => localStorage.setItem("pastor:locale:v1", "en"));
    await page.goto("/");
    await expect(page.getByRole("button", { name: en["nav.settings.aria"] })).toBeVisible();
    await expect.poll(() => [...scripts].filter((p) => p.startsWith("/assets/lang/"))).toEqual(["/assets/lang/" + lazy]);
  });
});

test("the installed app keeps the selected dictionary and opens a cold route when the server goes down", async ({ page }) => {
  test.setTimeout(0);
  const queued = await holdSwapServer();
  test.setTimeout(queued + 30_000);
  try {
    serveBuild("a");
    await pinLocale(page, "es");
    await page.goto(SWAP_BASE_URL);
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await expect.poll(() => page.evaluate(async () => {
      const requests = await Promise.all((await caches.keys()).map(async (key) => (await caches.open(key)).keys()));
      return requests.flat().map((req) => new URL(req.url).pathname).filter((path) => path.includes("/assets/lang/"));
    }), { timeout: 15_000 }).toEqual([expect.stringMatching(/\/es-/u)]);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    // Refuse every asset on the server itself. WebKit's browser-wide offline
    // emulation can reject navigations before a service worker ever sees them.
    await page.unrouteAll({ behavior: "wait" });
    setFail({ match: "/", status: 503, times: 200 });
    await page.goto(SWAP_BASE_URL + "/settings");
    await expect(page.getByText(es["settings.section.voice.title"], { exact: true })).toBeVisible();
  } finally {
    releaseSwapServer();
  }
});

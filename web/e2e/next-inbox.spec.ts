import { expect, test } from "@playwright/test";
import { pt } from "@/lib/i18n/messages/pt";
import { fixtureSnapshot } from "@/test/handlers";
import { installApiStub, pinLocale } from "./fixtures/api";

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await installApiStub(page);
  await pinLocale(page, "pt");
  await page.route((url) => url.pathname === "/api/snapshot", (route) => route.fulfill({
    json: {
      ...fixtureSnapshot,
      agents: fixtureSnapshot.agents.map((agent) => Object.assign({}, agent, {
        tabLabel: agent.agent === "codex" ? "Aplicação" : "Página de vendas",
        sessionName: agent.agent === "codex" ? "Revisão de interface no celular" : "Configurar pagamentos",
      })),
    },
  }));
  await page.goto("/");
  await expect(page.getByRole("searchbox", { name: pt["home.inbox.find"] })).toBeVisible();
});

test("navigation, search and agent targets fit narrow and landscape screens in both themes", async ({ page }) => {
  for (const [width, height] of [[320, 568], [390, 844], [430, 932], [844, 390], [768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: width === 390 || width === 844 ? "light" : "dark" });
    const create = page.getByRole("button", { name: pt["home.new.label"], exact: true });
    const inbox = page.locator('[data-slot="agent-inbox"]');
    await expect(inbox.locator('[data-glide-origin="pane"]')).toHaveCount(3);
    await expect(page.getByRole("searchbox")).toHaveCSS("font-size", "16px");
    await expect.poll(async () => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(create).toBeInViewport();
    const dock = await page.locator('[data-slot="home-dock"]').boundingBox();
    expect(dock!.y + dock!.height).toBeCloseTo(height, 0);
    const targets = page.locator('[data-slot="home-dock"] button, [data-glide-origin="pane"], [data-slot="agent-inbox"] button');
    const sizes = await targets.evaluateAll((nodes) => nodes.map((el) => {
      const r = el.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= window.innerWidth;
    }));
    expect(sizes.every(Boolean)).toBe(true);
    const last = inbox.locator('[data-glide-origin="pane"]').last();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport({ ratio: 0.99 });
    const row = await last.boundingBox();
    expect(row!.y + row!.height).toBeLessThanOrEqual(dock!.y + 1);
  }
});

test("a unique accent-free search opens the correct pane with Enter", async ({ page }) => {
  const search = page.getByRole("searchbox");
  await search.fill("revisao aplicacao");
  await expect(page.locator('[data-glide-origin="pane"]')).toHaveCount(1);
  await search.press("Enter");
  await expect(page).toHaveURL(/\/pane\/w2%3Ap1/u);
  await expect(page.getByPlaceholder(pt["composer.placeholder.reply"])).toBeVisible();
});

test("attention filter, long press and workspace view all remain available", async ({ page }) => {
  const toggle = page.getByRole("button", { name: pt["home.needsYouOnly"] });
  await toggle.click();
  const rows = page.locator('[data-glide-origin="pane"]');
  await expect(rows).toHaveCount(1);
  await rows.first().click({ button: "right" });
  await page.getByRole("dialog").getByRole("button", { name: pt["paneActions.pin.label"] }).click();
  await expect(page.getByRole("region", { name: pt["home.pinned.title"] })).toBeVisible();
  await expect(rows).toHaveCount(1);
  await page.getByRole("navigation").getByRole("button", { name: pt["home.tabs.dashboard"] }).click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("combobox", { name: pt["home.workspaceFilter.aria"] })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("navigation").getByRole("button", { name: pt["home.tabs.dashboard"] })).toHaveAttribute("aria-current", "page");
});

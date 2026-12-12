import { expect, test } from "@playwright/test";

import { pt } from "@/lib/i18n/messages/pt";
import { FIXTURE_CHAT_GEN, FIXTURE_SEQ_BASE, fixtureNewSpace, fixtureSnapshot, fixtureTranscript } from "@/test/handlers";
import { fill, installApiStub, pinLocale } from "./fixtures/api";

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await installApiStub(page);
  await pinLocale(page, "pt");
});

test("a failed conversation recovers without losing the live terminal or a draft", async ({ page }) => {
  let recovered = false;
  await page.route(/\/api\/snapshot/, (route) => route.fulfill({ json: {
    ...fixtureSnapshot,
    agents: fixtureSnapshot.agents.map((a) => Object.assign({}, a, { hasSession: true })),
  } }));
  await page.route(/\/api\/pane\/[^/?]+(?:\?.*)?$/, (route) => route.fulfill({ json: {
    paneId: "w2:p1", text: "\x1b[38;2;17;52;91mresultado\x1b[0m", revision: 1, truncated: false,
  } }));
  await page.route(/\/api\/pane\/[^/]+\/chat/, (route) => {
    if (!recovered) return route.fulfill({ status: 503, json: { error: "offline" } });
    return route.fulfill({ json: {
      paneId: "w2:p1", available: true, page: "live", gen: FIXTURE_CHAT_GEN, rev: 1,
      head: FIXTURE_SEQ_BASE + fixtureTranscript.length - 1, oldest: FIXTURE_SEQ_BASE, hasOlder: false,
      upserts: fixtureTranscript.map((entry, index) => Object.assign({}, entry, { seq: FIXTURE_SEQ_BASE + index })),
    } });
  });
  await page.goto("/pane/w2:p1");
  const output = page.getByText("resultado", { exact: true });
  await expect(output).toBeVisible();
  const draft = page.getByPlaceholder(pt["composer.placeholder.reply"]);
  await draft.fill("continuar");
  recovered = true;
  await page.getByRole("button", { name: pt["connection.retry"] }).click();
  await expect(page.getByText("what changed today?")).toBeVisible();
  await page.getByRole("button", { name: pt["chat.mode.option.terminal"], exact: true }).click();
  await expect(output).toBeVisible();
  await expect(draft).toHaveValue("continuar");
});

test("importing a Voice Memo gives an editable transcript without posting a reply", async ({ page }) => {
  let posts = 0;
  await page.route("**/api/config", (route) => route.fulfill({ json: {
    push: false, vapidPublicKey: "", stt: { provider: "codex", available: true },
  } }));
  await page.route("**/api/stt", (route) => {
    expect(route.request().headers()["content-type"]).toBe("audio/mp4");
    posts++;
    return route.fulfill({ json: { ok: true, text: "Olá, esta é uma mensagem de teste." } });
  });
  const replies: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/reply")) replies.push(request.url());
  });
  await page.goto("/pane/w2:p1");
  await page.getByRole("button", { name: pt["composer.attach.aria"] }).click();
  const selected = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: pt["composer.attach.audio"] }).click();
  await (await selected).setFiles({ name: "Gravação.m4a", mimeType: "audio/x-m4a", buffer: Buffer.from("clip") });
  await expect(page.getByPlaceholder(pt["composer.placeholder.reply"])).toHaveValue("Olá, esta é uma mensagem de teste.");
  expect(posts).toBe(1);
  expect(replies).toHaveLength(0);
});

test("the New screen starts the selected installed agent once", async ({ page }) => {
  await page.route(/\/api\/launchers(?:\?|$)/, (route) => route.fulfill({ json: {
    launchers: [], home: "/home/you",
    harnesses: [{ id: "claude", label: "Claude Code", found: true }, { id: "codex", label: "Codex", found: true }],
  } }));
  const started: unknown[] = [];
  await page.route(/\/api\/launch(?:\?|$)/, (route) => {
    started.push(route.request().postDataJSON());
    return route.fulfill({ json: fixtureNewSpace });
  });
  await page.goto("/new");
  await page.getByRole("combobox", { name: pt["newPage.kind.agent"] }).selectOption({ label: "Codex" });
  await page.getByRole("button", { name: pt["newPage.start"], exact: true }).click();
  await expect.poll(() => started.length).toBe(1);
  expect(started[0]).toMatchObject({ harness: "codex" });
});

test("a paired device gets its update notice even after another device dismissed the release", async ({ page }) => {
  await page.route(/\/api\/snapshot/, (route) => route.fulfill({ json: {
    ...fixtureSnapshot,
    update: {
      current: "1.1.0", latest: "1.2.0", latestUrl: null, checkedAt: Date.now(), bridgeStale: false,
      majorAvailable: null, majorUrl: null, releaseAvailable: true, dismissedVersion: "1.2.0",
    },
  } }));
  await page.goto("/");
  const offer = page.getByRole("button", { name: fill(pt["updateRibbon.available"], { version: "1.2.0" }) });
  await expect(offer).toBeVisible();
  await offer.click();
  await expect(page).toHaveURL(/\/settings\/updates/);
});

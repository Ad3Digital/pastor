import { expect, test } from "@playwright/test";

import { pt } from "@/lib/i18n/messages/pt";
import { FIXTURE_CHAT_GEN, FIXTURE_SEQ_BASE, fixtureNewSpace, fixtureSnapshot, fixtureTranscript } from "@/test/handlers";
import { fill, installApiStub, pinLocale } from "./fixtures/api";

test.use({ serviceWorkers: "block" });

test.beforeEach(async ({ page }) => {
  await installApiStub(page);
  await pinLocale(page, "pt");
});

test("tapping Chat or Terminal folds the keyboard and preserves the draft until Write", async ({ page }) => {
  const replies: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/reply")) replies.push(request.url());
  });
  await page.route(/\/api\/snapshot/, (route) => route.fulfill({ json: {
    ...fixtureSnapshot,
    agents: fixtureSnapshot.agents.map((a) => Object.assign({}, a, { hasSession: true })),
  } }));
  await page.route(/\/api\/pane\/[^/?]+(?:\?.*)?$/, (route) => route.fulfill({ json: {
    paneId: "w2:p1", text: "Saída do terminal", revision: 1, truncated: false,
  } }));
  await page.route(/\/api\/pane\/[^/]+\/chat/, (route) => route.fulfill({ json: {
    paneId: "w2:p1", available: true, page: "live", gen: FIXTURE_CHAT_GEN, rev: 1,
    head: FIXTURE_SEQ_BASE + fixtureTranscript.length - 1, oldest: FIXTURE_SEQ_BASE, hasOlder: false,
    upserts: fixtureTranscript.map((entry, index) => Object.assign({}, entry, { seq: FIXTURE_SEQ_BASE + index })),
  } }));
  await page.goto("/pane/w2:p1");
  const message = page.getByText("what changed today?", { exact: true });
  const draft = page.getByPlaceholder(pt["composer.placeholder.reply"]);
  const resume = page.getByRole("button", { name: pt["composer.resumeDraft"] });
  await draft.tap();
  await draft.fill("Não enviar\nAinda estou escrevendo");
  await expect(draft).toBeFocused();
  await message.tap();
  await expect(draft).not.toBeFocused();
  await expect(draft).toBeHidden();
  await expect(resume).toBeInViewport();
  await message.tap();
  await expect(draft).toBeHidden();
  await resume.tap();
  await expect(draft).toBeFocused();
  await expect(draft).toHaveValue("Não enviar\nAinda estou escrevendo");
  await page.getByRole("button", { name: pt["chat.mode.option.terminal"], exact: true }).tap();
  await expect(draft).toBeVisible();
  await draft.fill("");
  await page.getByText("Saída do terminal", { exact: true }).tap();
  await expect(draft).toBeHidden();
  await page.getByRole("button", { name: pt["composer.write"], exact: true }).tap();
  await expect(draft).toBeFocused();
  expect(replies).toHaveLength(0);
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

test("a short chat keeps the draft and latest answer clear when the keyboard or landscape takes the height", async ({ page }) => {
  const entries = Array.from({ length: 16 }, (_, i) => Object.assign({}, fixtureTranscript[i % 2]!, {
    uuid: "turn-" + i,
    parts: [{ kind: "text", text: (i % 2 === 0 ? "Pergunta " : "Resposta ") + i + " " + "texto ".repeat(35) }],
    seq: FIXTURE_SEQ_BASE + i,
  }));
  await page.route(/\/api\/snapshot/, (route) => route.fulfill({ json: {
    ...fixtureSnapshot,
    agents: fixtureSnapshot.agents.map((a) => Object.assign({}, a, { hasSession: true })),
  } }));
  await page.route(/\/api\/pane\/[^/]+\/chat/, (route) => route.fulfill({ json: {
    paneId: "w2:p1", available: true, page: "live", gen: FIXTURE_CHAT_GEN, rev: 1,
    head: FIXTURE_SEQ_BASE + entries.length - 1, oldest: FIXTURE_SEQ_BASE, hasOlder: false,
    upserts: entries,
  } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/pane/w2:p1");
  const draft = page.getByPlaceholder(pt["composer.placeholder.reply"]);
  const last = page.getByText(/^Resposta 15 /u);
  await expect(last).toBeInViewport();
  await expect(draft).toHaveCSS("font-size", "16px");
  await draft.fill("Revisar antes de enviar");
  for (const [width, height] of [[390, 400], [844, 390], [320, 380]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.locator('[data-slot="prompt-pin"]')).toBeHidden();
    await expect(draft).toHaveValue("Revisar antes de enviar");
    await expect(draft).toBeInViewport({ ratio: 0.99 });
    await expect(last).toBeInViewport();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});

test("a short New screen keeps the chosen agent, folder and Start reachable", async ({ page }) => {
  await page.route(/\/api\/launchers(?:\?|$)/, (route) => route.fulfill({ json: {
    launchers: [], home: "/home/you", harnesses: [{ id: "codex", label: "Codex", found: true }],
  } }));
  await page.goto("/new");
  const folder = page.getByRole("textbox", { name: pt["newPage.where"], exact: true });
  await folder.fill("/home/you/pastor");
  for (const [width, height] of [[320, 568], [390, 342], [844, 240]] as const) {
    await page.setViewportSize({ width, height });
    await folder.scrollIntoViewIfNeeded();
    await expect(folder).toHaveCSS("font-size", "16px");
    await expect(folder).toBeInViewport({ ratio: 0.99 });
    const start = page.getByRole("button", { name: pt["newPage.start"], exact: true });
    await expect(start).toBeInViewport({ ratio: 0.99 });
    await expect(page.getByTestId("new-page-summary")).toContainText("Codex");
    await expect.poll(async () => (await page.locator("[data-new-actions]").boundingBox())!.height).toBeLessThanOrEqual(70);
  }
});

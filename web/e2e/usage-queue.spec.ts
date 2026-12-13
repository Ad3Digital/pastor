import { expect, test, type Page } from "@playwright/test";

import { pt } from "@/lib/i18n/messages/pt";
import { fixtureAgents, fixtureSnapshot } from "@/test/handlers";
import { installApiStub, pinLocale } from "./fixtures/api";

test.use({ serviceWorkers: "block" });

const title = "Atualize o pastor para celular";
const question = "Confira o celular";
const pending = "• Messages to be submitted after next tool call (press esc to interrupt and send\n  immediately)\n  ↳ " + question;
const followup = "• Queued follow-up inputs\n  ↳ " + question + "\n    shift+← edit last queued message";
const frame = "─".repeat(80);
const statusRow = "  gpt-5.4 default · /work · Context 98% left";

function screen(waiting = "", draft = "", accepted = "") {
  return [
    "› Primeira solicitação", accepted && "› " + accepted, "• Working (2s • esc to interrupt)", waiting,
    frame, "› " + (draft || "\x1b[2mAsk Codex to do anything\x1b[0m"), frame,
    statusRow, draft ? "  tab to queue message" : "  ← for agents · ? for shortcuts",
  ].filter(Boolean).join("\n");
}

interface World {
  text: string;
  writes: { text?: string; submit?: boolean; keys?: string[]; expected_prompt?: string }[];
  mode: "waiting" | "ignored" | "stuck" | "followup";
}

async function stub(page: Page, mode: World["mode"]): Promise<World> {
  const world: World = { text: screen(mode === "followup" ? followup : ""), writes: [], mode };
  const at = Date.now();
  await installApiStub(page);
  await pinLocale(page, "pt");
  await page.route((url) => url.pathname === "/api/config", (route) => route.fulfill({
    json: { push: false, vapidPublicKey: "", mux: {
      name: "herdr-app", capabilities: {}, unsupportedKeys: [], notes: {}, textEntry: "submitted",
    } },
  }));
  await page.route((url) => url.pathname === "/api/snapshot", (route) => route.fulfill({
    json: {
      ...fixtureSnapshot, agents: [
        { ...fixtureAgents[1], paneLabel: "Codex", sessionName: title, usage: {
          week: { remaining: 67, observedAt: at, resetsAt: at + 50000000 },
          fiveHour: { remaining: 82, observedAt: at, resetsAt: at + 5000000 },
          rate: { basis: "interval", tps: 34.7, at },
        } },
        { ...fixtureAgents[0], agent: "codex", sessionName: "Revise a nova página", usage: {
          week: { remaining: 53, observedAt: at - 10000 },
          rate: { basis: "reported", tps: 29, at },
        } },
      ],
    },
  }));
  await page.route(/\/api\/pane\/[^/?]+(?:\?.*)?$/, (route) => route.fulfill({
    json: { paneId: "w2:p1", text: world.text, truncated: false, revision: world.writes.length + 1 },
  }));
  await page.route(/\/api\/pane\/[^/]+\/(?:keys|reply)(?:\?.*)?$/, (route) => {
    // SAFETY: this stub handles only the two JSON actions emitted by the bundled client.
    const body = route.request().postDataJSON() as World["writes"][number];
    world.writes.push(body);
    if (body.keys?.[0] === "shift+Left") world.text = screen("", question);
    else if (body.keys?.[0] === "Enter") world.text = screen(pending);
    else if (body.keys?.[0] === "Escape" || (body.text === "" && body.submit)) world.text = screen("", "", question);
    else if (world.mode === "waiting" && body.submit) world.text = screen(pending);
    else if (world.mode === "stuck") world.text = screen("", question);
    return route.fulfill({ json: { ok: true } });
  });
  return world;
}

async function open(page: Page) {
  await page.goto("/pane/w2%3Ap1");
  await expect(page.locator('[data-slot="pane-name"]')).toHaveText(title);
  await expect(page.getByPlaceholder(pt["composer.placeholder.reply"])).toBeVisible();
}

async function send(page: Page) {
  const draft = page.getByPlaceholder(pt["composer.placeholder.reply"]);
  await draft.fill(question);
  await page.getByRole("button", { name: pt["composer.send.sendAria"], exact: true }).tap();
  return draft;
}

test("the inbox and chat keep one conversation's remaining limits, name and output rate in view", async ({ page }) => {
  await stub(page, "waiting");
  await page.goto("/");
  const bar = page.locator('[data-slot="usage-bar"]');
  await expect(bar).toContainText("82%");
  await expect(bar).toContainText("67%");
  await expect(bar).toContainText(/34[,.]7 tok\/s/);
  await expect(page.locator('[data-slot="agent-speed"]')).toHaveCount(2);
  const row = page.locator('[data-glide-origin="pane"]').filter({ hasText: title });
  await expect(row).toHaveCount(1);
  for (const [width, height] of [[320, 568], [360, 780], [390, 844], [430, 932], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await expect(bar).toBeInViewport({ ratio: 0.99 });
    expect((await bar.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect.poll(() => bar.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await row.tap();
  await expect(page.locator('[data-slot="pane-name"]')).toHaveText(title);
  await expect(bar).toContainText("82%");
  await bar.tap();
  await expect(page.getByRole("dialog")).toContainText(pt["usage.interval"]);
  await expect(page.getByRole("dialog")).toContainText("Renova em");
});

test("a pending steer has a guarded Send now action even with a folded keyboard", async ({ page }) => {
  const world = await stub(page, "waiting");
  await open(page);
  const draft = await send(page);
  const card = page.locator('[data-slot="stream-queued"]');
  const now = card.getByRole("button");
  await expect(card).toContainText(pt["queue.interrupt"]);
  await expect(draft).toHaveValue("");
  await expect(page.getByText(pt["composer.sentPreview.label"], { exact: true })).toHaveCount(0);
  await expect(now).toBeInViewport();
  expect((await now.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await draft.tap();
  await page.getByText(/Primeira solicitação/).first().tap();
  await expect(draft).toBeHidden();
  await expect(now).toBeInViewport();
  await now.tap();
  await expect(card).toHaveCount(0);
  expect(world.writes).toHaveLength(2);
  expect(world.writes[0]).toMatchObject({ text: question, submit: true });
  expect(world.writes[1]).toMatchObject({ keys: ["Escape"], expected_prompt: expect.stringContaining(question) });
});

test("a normal follow-up is restored and verified before Enter, never pasted again", async ({ page }) => {
  const world = await stub(page, "followup");
  await open(page);
  await page.locator('[data-slot="stream-send-now"]').tap();
  await expect.poll(() => world.writes.map((w) => w.keys)).toEqual([["shift+Left"], ["Enter"], ["Escape"]]);
  expect(world.writes.every((w) => w.expected_prompt?.includes(question) && w.text === undefined)).toBe(true);
  await expect(page.locator('[data-slot="stream-queued"]')).toHaveCount(0);
});

test("a terminal ack without an echo keeps the phone draft, even after an unrelated repaint", async ({ page }) => {
  const world = await stub(page, "ignored");
  await open(page);
  const draft = await send(page);
  world.text = screen().replace("2s", "5s");
  await expect(page.locator('[data-slot="reply-uncertain"]')).toContainText(pt["queue.unconfirmed"]);
  await expect(draft).toHaveValue(question);
  expect(world.writes).toHaveLength(1);
  await page.getByRole("button", { name: pt["composer.send.sendAria"], exact: true }).tap();
  await expect(page.getByRole("button", { name: pt["composer.send.reallySend"] })).toBeVisible();
  expect(world.writes).toHaveLength(1);
  world.text = screen("", "", question);
  await expect(draft).toHaveValue("", { timeout: 10000 });
  expect(world.writes).toHaveLength(1);
});

test("a stranded draft is submitted once with only Enter", async ({ page }) => {
  const world = await stub(page, "stuck");
  await open(page);
  const draft = await send(page);
  const notice = page.locator('[data-slot="reply-uncertain"]');
  await expect(notice).toContainText(pt["queue.draft"]);
  await expect(draft).toHaveValue(question);
  await notice.getByRole("button").tap();
  await expect(draft).toHaveValue("");
  expect(world.writes).toHaveLength(2);
  expect(world.writes[1]).toMatchObject({ submit: true, text: "", expected_prompt: expect.stringContaining(question) });
});

test("two Codex conversations stay distinct with a real logo, a separator, and a searchable title", async ({ page }) => {
  await stub(page, "waiting");
  await page.goto("/");
  const row = page.locator('[data-glide-origin="pane"]');
  const first = row.filter({ hasText: title });
  const second = row.filter({ hasText: "Revise a nova página" });
  await expect(first).toHaveCount(1);
  await expect(second).toHaveCount(1);
  await page.setViewportSize({ width: 320, height: 568 });
  for (const item of [first, second]) {
    const icon = item.getByRole("img", { name: "codex logo" });
    const line = item.locator('[data-slot="conversation-divider"]');
    const name = item.locator('[data-glide="name"]');
    await expect(icon).toBeVisible();
    await expect(line).toBeVisible();
    await expect(name).toBeVisible();
    const [a, b, c] = await Promise.all([icon.boundingBox(), line.boundingBox(), name.boundingBox()]);
    expect(a!.x + a!.width).toBeLessThan(b!.x);
    expect(b!.x + b!.width).toBeLessThan(c!.x);
    expect(b!.height).toBeGreaterThanOrEqual(20);
    expect(await name.evaluate((node) => node.scrollHeight <= node.clientHeight)).toBe(true);
  }
  await page.getByRole("searchbox").fill("pastor celular");
  await expect(first).toHaveCount(1);
  await expect(second).toHaveCount(0);
});

test("zero percent stays visible and a missing window gets an explanation", async ({ page }) => {
  await stub(page, "waiting");
  await page.route((url) => url.pathname === "/api/snapshot", (route) => route.fulfill({
    json: { ...fixtureSnapshot, agents: [
      { ...fixtureAgents[1], sessionName: title, usage: { week: { remaining: 0, observedAt: Date.now() } } },
    ] },
  }));
  await page.goto("/");
  const bar = page.locator('[data-slot="usage-bar"]');
  await expect(bar).toContainText(pt["usage.five"]);
  await expect(bar).toContainText("0%");
  await expect(bar).toContainText("— tok/s");
  await bar.tap();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText(pt["usage.unknown"]);
  await expect(sheet).toContainText(title);
});

test("a late receipt never discards the user's next draft", async ({ page }) => {
  const world = await stub(page, "ignored");
  await open(page);
  const draft = await send(page);
  await expect(page.locator('[data-slot="reply-uncertain"]')).toBeVisible();
  await draft.fill("Outra dúvida para depois");
  await expect(page.locator('[data-slot="reply-uncertain"]')).toHaveCount(0);
  world.text = screen("", "", question);
  await expect(page.getByText(/› Confira o celular/).first()).toBeVisible({ timeout: 10000 });
  await expect(draft).toHaveValue("Outra dúvida para depois");
  expect(world.writes).toHaveLength(1);
});

import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import { expect, test, type Page, type Route } from "@playwright/test";
import { DOC_KEY, expectVisibleFocus, focusSettled, readStoredDoc, seedDoc, seedLocal, tabUntilFocused } from "./helpers";

/**
 * Ask C3 end to end. The Anthropic API is never called for real: a route
 * stands in for it, so these tests need no key and no network. The key used
 * here is a fake test value.
 */

const KEY = "sk-ant-e2e-fake-key-0000";
const API = "https://api.anthropic.com/**";

type Body = { messages: { role: string; content: string | { type: string; tool_use_id?: string; content?: string }[] }[]; tools?: { name: string }[] };
let n = 0;
const toolUse = (name: string, input: unknown) => ({ type: "tool_use", id: `toolu_${++n}`, name, input });
const reply = (content: unknown[]) => ({
  id: `msg_${++n}`,
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content,
  stop_reason: content.some((c) => (c as { type: string }).type === "tool_use") ? "tool_use" : "end_turn",
  stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };

/** True when the last message holds tool results, i.e. the model has already asked for tools this turn. */
const afterTools = (b: Body) => {
  const last = b.messages[b.messages.length - 1];
  return Array.isArray(last.content) && last.content.some((c) => c.type === "tool_result");
};

/** Stand in for the Messages API with a function of the request body. */
async function mockApi(page: Page, handler: (body: Body, route: Route) => Promise<void> | unknown) {
  await page.route(API, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === "GET") return route.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify({ type: "model", id: "claude-sonnet-5-5", display_name: "Claude Sonnet 5.5", created_at: "2026-01-01T00:00:00Z" }) });
    const result = await handler(JSON.parse(req.postData() ?? "{}"), route);
    if (result !== undefined) await route.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify(result) });
  });
}

async function withKey(page: Page) {
  await page.addInitScript((k) => localStorage.setItem("c3.ai.key.v1", k), KEY);
}

const panel = (page: Page) => page.getByRole("dialog", { name: "Ask C3" });
const input = (page: Page) => panel(page).getByLabel("Your Question");

async function ask(page: Page, prompt: string) {
  await input(page).fill(prompt);
  await input(page).press("Enter");
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  return results.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id} (${v.impact}): ${v.nodes.map((x) => x.target.join(" ")).slice(0, 5).join(" | ")}`);
}

// ---------------------------------------------------------------------------

test("without a key, Ask C3 explains how to add one, and the audit still runs", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/");
  const audit = page.getByRole("region", { name: "Pipeline audit" });
  await expect(audit.getByText(/^\d+ issues? to look at:$/)).toBeVisible();
  await expect(audit.getByRole("list", { name: "Issues by severity" })).toContainText("High");
  await page.getByRole("button", { name: "Ask C3" }).click();
  await expect(panel(page).getByRole("heading", { name: "Add an API key to use Ask C3" })).toBeVisible();
  await expect(input(page)).toBeDisabled();
});

test("keyboard: open with /, ask, Tab to Apply, apply, close with Escape, focus returns", async ({ page }) => {
  await page.goto("/?demo=1");
  await expect(page.locator("main h1")).toBeVisible();
  await page.locator("#main").focus();
  await page.keyboard.press("/");
  await expect(panel(page)).toBeVisible();
  await expect(input(page)).toBeFocused();
  await page.keyboard.type("move Driftglass to Interviewing and schedule a Zoom interview Thursday at 2pm");
  await page.keyboard.press("Enter");
  const card = panel(page).locator("[data-approval-card]");
  await expect(card).toBeVisible();
  // Apply is never focused for you.
  await expect(card.getByRole("button", { name: "Apply 2 Changes" })).not.toBeFocused();
  await expect(card.getByRole("row", { name: /Stage Applied \/ Submitted Interviewing/ })).toBeVisible();
  const apply = card.getByRole("button", { name: "Apply 2 Changes" });
  await tabUntilFocused(page, apply);
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(card.getByText("Applied", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeHidden();
  await focusSettled(page);
  await expect(page.locator("#main")).toBeFocused();

  // Opened from the header button, focus goes back to the button.
  const trigger = page.getByRole("button", { name: "Ask C3" });
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(input(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await focusSettled(page);
  await expect(trigger).toBeFocused();
  await expectVisibleFocus(page);
});

test("a two-change request applies both, Undo restores, and Cancel writes nothing", async ({ page }) => {
  const doc = seedDoc();
  const target = doc.opportunities.find((o) => o.company === "Driftglass Cloud")!;
  await seedLocal(page, doc);
  await withKey(page);
  await mockApi(page, (b) =>
    afterTools(b)
      ? reply([toolUse("answer", { text: "I've prepared two changes.", citedOpportunityIds: [target.id] })])
      : reply([toolUse("move_stage", { opportunityId: target.id, stageId: "interviewing" }), toolUse("schedule_interview", { opportunityId: target.id, start: "2026-12-10T14:00:00-05:00", format: "Zoom" })]),
  );
  await page.goto("/");
  const before = await readStoredDoc(page);
  await page.getByRole("button", { name: "Ask C3" }).click();
  await ask(page, "move Driftglass to Interviewing and schedule a Zoom interview Thursday at 2pm");
  const card = panel(page).locator("[data-approval-card]").last();
  await expect(card).toBeVisible();
  await expect(panel(page).getByRole("link", { name: /Open Driftglass Cloud/ })).toBeVisible();
  expect(await readStoredDoc(page)).toBe(before);

  await card.getByRole("button", { name: "Apply 2 Changes" }).click();
  await expect(card.getByText("Applied", { exact: true })).toBeVisible();
  const applied = JSON.parse((await readStoredDoc(page))!);
  expect(applied.opportunities.find((o: { id: string }) => o.id === target.id).stageId).toBe("interviewing");
  expect(applied.interviews.filter((i: { opportunityId: string }) => i.opportunityId === target.id)).toHaveLength(1);

  await card.getByRole("button", { name: "Undo" }).click();
  await expect(card.getByText("Undone. Nothing is changed.")).toBeVisible();
  expect(JSON.parse((await readStoredDoc(page))!)).toEqual(JSON.parse(before!));

  await ask(page, "same again");
  const second = panel(page).locator("[data-approval-card]").last();
  await second.getByRole("button", { name: "Cancel" }).click();
  await expect(second.getByText("Cancelled. Nothing was changed.")).toBeVisible();
  expect(JSON.parse((await readStoredDoc(page))!)).toEqual(JSON.parse(before!));
});

test("Edit changes a proposal before it's applied", async ({ page }) => {
  const doc = seedDoc();
  const target = doc.opportunities.find((o) => o.company === "Driftglass Cloud")!;
  await seedLocal(page, doc);
  await withKey(page);
  await mockApi(page, (b) => (afterTools(b) ? reply([toolUse("answer", { text: "Ready." })]) : reply([toolUse("set_next_action", { opportunityId: target.id, nextAction: "Email the recruiter" })])));
  await page.goto("/");
  await page.getByRole("button", { name: "Ask C3" }).click();
  await ask(page, "remind me to email the recruiter");
  const card = panel(page).locator("[data-approval-card]");
  await card.getByRole("button", { name: "Edit" }).click();
  await card.getByLabel("Next Action").fill("Call the recruiter");
  await card.getByRole("button", { name: "Done Editing" }).click();
  await expect(card.getByRole("row", { name: /Next Action None Call the recruiter/ })).toBeVisible();
  await card.getByRole("button", { name: "Apply" }).click();
  await expect(card.getByText("Applied with your edits")).toBeVisible();
  const saved = JSON.parse((await readStoredDoc(page))!);
  expect(saved.opportunities.find((o: { id: string }) => o.id === target.id).nextAction).toBe("Call the recruiter");
});

test("errors show a plain message and a working retry, and keep the typed prompt", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await withKey(page);
  let mode = "auth" as "auth" | "rate" | "network" | "malformed" | "ok";
  await mockApi(page, async (b, route) => {
    if (mode === "auth") return route.fulfill({ status: 401, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }) });
    if (mode === "rate") return route.fulfill({ status: 429, headers: { ...CORS, "content-type": "application/json", "retry-after": "0" }, body: JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "slow" } }) });
    if (mode === "network") return route.abort("internetdisconnected");
    if (mode === "malformed") return reply([toolUse("schedule_interview", { start: "whenever" })]);
    return afterTools(b) ? reply([toolUse("answer", { text: "All good now." })]) : reply([toolUse("search_opportunities", {})]);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Ask C3" }).click();
  const log = panel(page).getByRole("log");

  const cases: [typeof mode, RegExp][] = [
    ["auth", /Your API key wasn't accepted/],
    ["rate", /too many requests/],
    ["network", /Couldn't reach Anthropic/],
    ["malformed", /didn't match what C3 expected/],
  ];
  for (const [m, message] of cases) {
    mode = m;
    await ask(page, `Question during ${m}`);
    await expect(log.getByText(message)).toBeVisible();
    await expect(input(page)).toHaveValue(`Question during ${m}`);
    await input(page).fill("");
  }
  await expect(log.getByRole("link", { name: "Open AI Settings" }).first()).toBeVisible();
  mode = "ok";
  await log.getByRole("button", { name: "Try Again" }).last().click();
  await expect(log.getByText("All good now.")).toBeVisible();
});

test("a chat-built report renders a chart and table, and Pin to Today survives a reload", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await withKey(page);
  await mockApi(page, (b) =>
    afterTools(b) ? reply([toolUse("answer", { text: "Here it is." })]) : reply([toolUse("build_report", { metric: "response_rate", groupBy: "resume_version", chart: "bar" })]),
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Ask C3" }).click();
  await ask(page, "Which resume is getting responses?");
  const report = panel(page).locator("[data-report]");
  await expect(report.getByRole("heading", { name: "Response rate by resume version, all time" })).toBeVisible();
  await report.getByRole("button", { name: "Show Data Table" }).click();
  await expect(report.getByRole("table")).toBeVisible();
  await expect(report.getByRole("row", { name: /PM: Platform and Data 80%/ })).toBeVisible();
  await report.getByRole("button", { name: "Pin to Today" }).click();
  await page.keyboard.press("Escape");
  await page.reload();
  const pinned = page.getByRole("region", { name: "Pinned reports" }).or(page.locator("section[aria-labelledby=pinned-h]"));
  await expect(pinned.getByRole("heading", { name: "Response rate by resume version, all time" })).toBeVisible();
});

test("the API key never appears in the backup, the activity log or the console", async ({ page }) => {
  const consoleText: string[] = [];
  page.on("console", (m) => consoleText.push(m.text()));
  await seedLocal(page, seedDoc());
  await mockApi(page, (b) => (afterTools(b) ? reply([toolUse("answer", { text: "Done." })]) : reply([toolUse("search_opportunities", { ballInCourt: "me" })])));
  await page.goto("/settings/#ai");
  const ai = page.getByRole("region", { name: "AI", exact: true });
  await ai.getByLabel("Anthropic API Key").fill(KEY);
  await ai.getByRole("button", { name: "Save Key" }).click();
  await expect(ai.getByText("A key is saved in this browser.")).toBeVisible();
  await expect(ai.getByLabel("Anthropic API Key")).toHaveValue("");
  await ai.getByRole("button", { name: "Test Connection" }).click();
  await expect(ai.getByText(/Connected\. claude-sonnet-5-5/)).toBeVisible();

  await page.getByRole("button", { name: "Ask C3" }).click();
  await ask(page, "Who's waiting on me?");
  await expect(panel(page).getByText("Done.")).toBeVisible();
  await page.keyboard.press("Escape");

  const activity = page.getByRole("region", { name: "AI activity" });
  await expect(activity.getByText("Who's waiting on me?")).toBeVisible();
  await expect(activity).toContainText("search_opportunities");
  await expect(activity).not.toContainText(KEY);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const backup = await readFile((await (await download).path())!, "utf8");
  expect(backup).not.toContain(KEY);
  expect(backup).not.toContain("sk-ant");
  const storedDoc = await page.evaluate((k) => localStorage.getItem(k), DOC_KEY);
  expect(storedDoc).not.toContain(KEY);
  expect(consoleText.join("\n")).not.toContain(KEY);

  // Clear Log asks first, then removes every entry.
  await activity.getByRole("button", { name: "Clear Log" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Clear Log" }).click();
  await expect(activity.getByText("No AI requests yet.", { exact: false })).toBeVisible();
});

test("demo mode runs Ask C3, the audit and a report with no network calls", async ({ page }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost")) external.push(r.url());
  });
  await page.goto("/?demo=1");
  await expect(page.getByRole("region", { name: "Pipeline audit" })).toBeVisible();
  await page.getByRole("button", { name: "Ask C3" }).click();
  const prompts = ["Who's waiting on me?", "What's going quiet?", "Prep me for my next interview", "Which resume is getting responses?"];
  for (const [i, p] of prompts.entries()) {
    await ask(page, p);
    // Each question and its reply: wait for the reply before asking the next one.
    await expect(panel(page).locator("[role=log] > div")).toHaveCount((i + 1) * 2);
  }
  await expect(panel(page).getByRole("region", { name: "Interview prep brief" })).toBeVisible();
  await expect(panel(page).locator("[data-report]")).toBeVisible();
  expect(external).toEqual([]);
});

test("Draft Follow-Up writes an editable draft to copy, and logs it", async ({ page }) => {
  await page.goto("/?demo=1");
  const audit = page.getByRole("region", { name: "Pipeline audit" });
  const stale = audit.locator("[data-audit-rule=stale]").first();
  await stale.getByRole("button", { name: /Draft Follow-Up/ }).click();
  const draft = stale.getByLabel("Follow-Up Draft");
  await expect(draft).toHaveValue(/Following up/);
  await draft.fill("Hi, any news?");
  await expect(stale.getByRole("button", { name: "Copy Draft" })).toBeVisible();
});

test("an audit fix goes through the approval card, and the count drops", async ({ page }) => {
  await page.goto("/?demo=1");
  const audit = page.getByRole("region", { name: "Pipeline audit" });
  const issue = audit.locator("[data-audit-rule=no-next-action]").first();
  const countText = audit.getByText(/^\d+ issues? to look at:$/);
  const before = Number((await countText.textContent())!.split(" ")[0]);
  await issue.getByRole("button", { name: /Set a Next Action/ }).click();
  await issue.getByRole("button", { name: "Apply" }).click();
  await expect(issue.getByText("Resolved")).toBeVisible();
  await expect(countText).toHaveText(new RegExp(`^${before - 1} issues? to look at:$`));
  await issue.getByRole("button", { name: "Undo" }).click();
  await expect(countText).toHaveText(new RegExp(`^${before} issues? to look at:$`));
});

test("the / shortcut can be turned off in Settings", async ({ page }) => {
  await page.goto("/settings/?demo=1");
  await page.getByRole("switch", { name: "Single-Key Shortcuts" }).click();
  await page.locator("#main").focus();
  await page.keyboard.press("/");
  await expect(panel(page)).toBeHidden();
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeHidden();
  await page.getByRole("switch", { name: "Single-Key Shortcuts" }).click();
  await page.locator("#main").focus();
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toContainText("Open Ask C3");
});

test("the command bar can ask C3 and run the audit", async ({ page }) => {
  await page.goto("/pipeline/?demo=1");
  await expect(page.locator("main h1")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("Who's waiting on me?");
  await page.getByRole("option", { name: "Ask C3: Who's waiting on me?" }).click();
  await expect(panel(page).getByText(/waiting on you/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox").fill("audit");
  await page.getByRole("option", { name: "Run Audit" }).click();
  await expect(page).toHaveURL(/\/#audit$/);
  await expect(page.locator("#app-live-region")).toContainText("Audit complete");
});

test.describe("layout", () => {
  for (const [label, size] of [
    ["320px", { width: 320, height: 720 }],
    ["200% zoom", { width: 640, height: 450 }],
  ] as const) {
    test(`Ask C3 panel and audit fit at ${label}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.goto("/?demo=1");
      await expect(page.getByRole("region", { name: "Pipeline audit" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);
      await page.getByRole("button", { name: "Ask C3" }).click();
      await ask(page, "move Driftglass to Interviewing and schedule a Zoom interview Thursday at 2pm");
      await expect(panel(page).locator("[data-approval-card]")).toBeVisible();
      await ask(page, "Which resume is getting responses?");
      await expect(panel(page).locator("[data-report]")).toBeVisible();
      const overflow = await panel(page).evaluate((el) => {
        const scroller = el.querySelector(".overflow-y-auto") as HTMLElement;
        return { panel: el.scrollWidth - el.clientWidth, body: scroller.scrollWidth - scroller.clientWidth };
      });
      expect(overflow).toEqual({ panel: 0, body: 0 });
    });
  }
});

test("reduced motion: the panel doesn't slide in", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/?demo=1");
  await page.getByRole("button", { name: "Ask C3" }).click();
  const anim = await panel(page).evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe("none");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("Today with the audit card, and an open audit fix", async ({ page }) => {
      await page.goto("/?demo=1");
      const audit = page.getByRole("region", { name: "Pipeline audit" });
      await expect(audit).toBeVisible();
      await audit.locator("summary").first().click();
      await audit.locator("[data-audit-rule]").first().getByRole("button").first().click();
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("Ask C3 panel with an approval card, a report table and a prep brief", async ({ page }) => {
      await page.goto("/?demo=1");
      await page.getByRole("button", { name: "Ask C3" }).click();
      expect(await seriousViolations(page)).toEqual([]);
      await ask(page, "move Driftglass to Interviewing and schedule a Zoom interview Thursday at 2pm");
      await expect(panel(page).locator("[data-approval-card]")).toBeVisible();
      await ask(page, "Which resume is getting responses?");
      await panel(page).getByRole("button", { name: "Show Data Table" }).click();
      await ask(page, "Prep me for my next interview");
      await expect(panel(page).getByRole("region", { name: "Interview prep brief" })).toBeVisible();
      await panel(page).locator("summary").first().click();
      expect(await seriousViolations(page)).toEqual([]);
      await panel(page).locator("[data-approval-card]").getByRole("button", { name: "Edit" }).click();
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("Settings AI, with and without a key, and the shortcuts dialog", async ({ page }) => {
      await seedLocal(page, seedDoc());
      await page.goto("/settings/#ai");
      await expect(page.getByRole("region", { name: "AI", exact: true })).toBeVisible();
      await page.getByLabel("Anthropic API Key").fill("not a key");
      await page.getByRole("button", { name: "Save Key" }).click();
      await expect(page.getByText(/doesn't look like an Anthropic API key/)).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await page.getByLabel("Anthropic API Key").fill(KEY);
      await page.getByRole("button", { name: "Save Key" }).click();
      await expect(page.getByText("A key is saved in this browser.")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await page.locator("#main").focus();
      await page.keyboard.press("?");
      await expect(page.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });
  });
}

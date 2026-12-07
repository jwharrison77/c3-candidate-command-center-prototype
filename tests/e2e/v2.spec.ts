import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { STAGE_IDS, type C3Document, type OnboardingTask } from "../../src/lib/schema";
import { liveRegion, readStoredDoc, seedDoc, seedLocal, tabUntilFocused } from "./helpers";

/**
 * Ask C3 v2: onboarding, pre-checks, offers, benefits, debriefs and reports.
 * The Anthropic API is never called for real: a route stands in for it, and
 * the key is a fake test value.
 */

const KEY = "sk-ant-e2e-fake-key-0000";
const API = "https://api.anthropic.com/**";
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,OPTIONS" };
const SSN_MESSAGE = "For your security, keep this in the employer's onboarding portal. C3 only tracks whether it's done.";

let n = 0;
const toolReply = (name: string, input: unknown) => ({
  id: `msg_${++n}`,
  type: "message",
  role: "assistant",
  model: "claude-sonnet-5-5",
  content: [{ type: "tool_use", id: `toolu_${++n}`, name, input }],
  stop_reason: "tool_use",
  stop_sequence: null,
  usage: { input_tokens: 1, output_tokens: 1 },
});

/** Answer every Messages API call with one tool call, and keep the request bodies. */
async function mockTool(page: Page, name: string, input: unknown) {
  const bodies: string[] = [];
  await page.route(API, async (route) => {
    const req = route.request();
    if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    if (req.method() === "GET")
      return route.fulfill({
        status: 200,
        headers: { ...CORS, "content-type": "application/json" },
        body: JSON.stringify({ type: "model", id: "claude-sonnet-5-5" }),
      });
    bodies.push(req.postData() ?? "");
    await route.fulfill({ status: 200, headers: { ...CORS, "content-type": "application/json" }, body: JSON.stringify(toolReply(name, input)) });
  });
  return bodies;
}

const withKey = (page: Page) => page.addInitScript((k) => localStorage.setItem("c3.ai.key.v1", k), KEY);

/** Collect every request that leaves localhost. */
function external(page: Page) {
  const urls: string[] = [];
  page.on("request", (r) => {
    if (!r.url().startsWith("http://localhost")) urls.push(r.url());
  });
  return urls;
}

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map(
      (v) =>
        `${v.id} (${v.impact}): ${v.nodes
          .map((x) => x.target.join(" "))
          .slice(0, 5)
          .join(" | ")}`,
    );
}

const idOf = (doc: C3Document, company: string) => doc.opportunities.find((o) => o.company === company)!.id;
const stored = async (page: Page) => JSON.parse((await readStoredDoc(page))!) as C3Document;
const tasksOf = (doc: C3Document, oppId: string) =>
  Object.fromEntries(doc.onboardingTasks.filter((t) => t.opportunityId === oppId).map((t) => [t.key, t])) as Record<string, OnboardingTask>;

/** A seed where moving Vantafield to Offer Accepted raises no warnings. */
function quietSeed(location: string) {
  return seedDoc((d) => {
    for (const o of d.opportunities) {
      if (o.company === "Vantafield Security") {
        o.location = location;
        o.nextAction = undefined;
        o.nextActionDue = undefined;
      } else if (o.stageId === STAGE_IDS.interviewing || o.stageId === STAGE_IDS.offer) {
        o.stageId = STAGE_IDS.applied;
      }
    }
  });
}

async function openMoveMenu(page: Page) {
  await page
    .getByRole("button", { name: /^Move To another stage/ })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Offer Accepted" }).click();
}

async function openInDemo(page: Page, company: string) {
  await page.goto("/pipeline/?demo=1");
  await page.locator("h3 button", { hasText: company }).click();
  await page.getByRole("link", { name: "Open Full Page" }).click();
  await expect(page.getByRole("heading", { level: 1, name: new RegExp(company) })).toBeVisible();
}

const startDialog = (page: Page) => page.getByRole("dialog", { name: /Set up onboarding for/ });

// ---------------------------------------------------------------------------
// Onboarding

test("accepting a Georgia offer with no warnings skips the pre-check and builds the checklist with the right dates", async ({ page }) => {
  const doc = quietSeed("Atlanta, GA");
  const id = idOf(doc, "Vantafield Security");
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${id}`);
  await openMoveMenu(page);

  await expect(startDialog(page)).toBeVisible();
  await expect(page.locator("[data-precheck]")).toHaveCount(0);
  await expect(startDialog(page).getByLabel(/Work State/)).toHaveValue("GA");
  await expect(startDialog(page).getByText("Filled in from the location, Atlanta, GA")).toBeVisible();
  await startDialog(page)
    .getByLabel(/Start Date/)
    .fill("2027-01-11");
  await startDialog(page).getByRole("button", { name: "Accept Offer and Create Checklist" }).click();
  await expect(liveRegion(page)).toContainText("Checklist created with 14 tasks");
  await expect(liveRegion(page)).toContainText("Filled in from this opportunity");

  await page.getByRole("tab", { name: /Onboarding/ }).click();
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "0 of 14 tasks complete");
  await expect(page.locator("[data-task-key=state-withholding]")).toContainText("Georgia Form G-4");
  await expect(page.getByText("Georgia uses Form G-4.")).toBeVisible();
  await expect(page.getByText(/^State rules last reviewed: .+\. Confirm with your employer\.$/)).toBeVisible();
  await expect(page.locator("[data-task-key=i9-2]")).toContainText("Bring acceptable identity and work authorization documents");

  const tasks = tasksOf(await stored(page), id);
  expect(tasks["i9-1"].dueDate?.slice(0, 10)).toBe("2027-01-11");
  expect(tasks["i9-2"].dueDate?.slice(0, 10)).toBe("2027-01-14");
  expect(tasks["benefits"].dueDate?.slice(0, 10)).toBe("2027-02-10");
  expect(tasks["state-withholding"].title).toBe("Georgia Form G-4");
});

test("a Texas start has no state form and says so", async ({ page }) => {
  const doc = quietSeed("Austin, TX");
  const id = idOf(doc, "Vantafield Security");
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${id}`);
  await openMoveMenu(page);
  await startDialog(page)
    .getByLabel(/Start Date/)
    .fill("2027-01-11");
  await startDialog(page).getByRole("button", { name: "Accept Offer and Create Checklist" }).click();
  await page.getByRole("tab", { name: /Onboarding/ }).click();
  await expect(page.getByText("Texas has no state income tax on wages, so there's no state withholding form.")).toBeVisible();
  await expect(page.locator("[data-task-key=state-withholding]")).toHaveCount(0);
  expect(Object.keys(tasksOf(await stored(page), id))).toHaveLength(13);
});

test("notes that look like an SSN are refused, with the message tied to the field", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${idOf(doc, "Northwind Outfitters")}&tab=onboarding`);
  const row = page.locator("[data-task-key=background]");
  await row.locator("summary").click();
  const notes = row.getByLabel("Notes");
  await notes.fill("My SSN is 123-45-6789");
  await row.getByRole("button", { name: "Save Task" }).click();
  await expect(row.getByText(SSN_MESSAGE)).toBeVisible();
  await expect(notes).toHaveAttribute("aria-invalid", "true");
  await expect(notes).toHaveAccessibleDescription(new RegExp(SSN_MESSAGE.replace(/[.']/g, ".")));
  expect(await readStoredDoc(page)).not.toContain("123-45-6789");
});

test("Mark Signed records the date and the Agreements count goes up, unsigned first", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${idOf(doc, "Northwind Outfitters")}&tab=onboarding`);
  const group = page.getByRole("region", { name: "Agreements" });
  await expect(group.getByText("2 of 4 signed")).toBeVisible();
  // Unsigned items come first.
  await expect(
    group
      .locator("li")
      .first()
      .getByRole("button", { name: /Mark Signed/ }),
  ).toBeVisible();
  await group
    .getByRole("button", { name: /Mark Signed/ })
    .first()
    .click();
  await expect(group.getByText("3 of 4 signed")).toBeVisible();
  await expect(liveRegion(page)).toContainText("signed");
  await expect(group.getByText(/^Signed /)).toHaveCount(3);
});

test("onboarding tasks due soon show on Today", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/");
  const due = page.locator("#onboarding-due");
  await expect(due.getByRole("heading", { name: "Onboarding due soon" })).toBeVisible();
  await expect(due.getByRole("link").first()).toHaveAttribute("href", /tab=onboarding/);
});

// ---------------------------------------------------------------------------
// Pre-check

test("the pre-check appears when another opportunity is active, Go Back is focused and moves nothing", async ({ page }) => {
  const doc = seedDoc();
  const id = idOf(doc, "Vantafield Security");
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${id}`);
  await openMoveMenu(page);
  const dialog = page.getByRole("dialog", { name: "Before you move Vantafield Security to Offer Accepted" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Go Back" })).toBeFocused();
  await expect(dialog.getByText(/other opportunit(y is|ies are) still in Offer or Interviewing/)).toBeVisible();
  await expect(dialog.getByText("Medium").first()).toBeVisible();
  await dialog.getByRole("button", { name: "Go Back" }).click();
  await expect(dialog).toBeHidden();
  expect((await stored(page)).opportunities.find((o) => o.id === id)!.stageId).toBe(STAGE_IDS.offer);

  await openMoveMenu(page);
  await page.getByRole("button", { name: "Continue Anyway" }).click();
  await expect(startDialog(page)).toBeVisible();
});

// ---------------------------------------------------------------------------
// Offers

test("What Changed? shows the diff, and the summary uses only the diff and is logged", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  await withKey(page);
  const bodies = await mockTool(page, "explain_offer_change", {
    summary: "The base went from $180,000 to $188,000, up $8,000 (+4.4%). Paid time off went from 15 days to 20 days.",
  });
  await page.goto(`/opportunity/?id=${idOf(doc, "Vantafield Security")}`);
  await page.getByRole("button", { name: "What Changed?" }).click();
  const table = page.locator("[data-diff-table]");
  await expect(table.getByRole("row", { name: /Base Minimum/ })).toContainText("+$8,000 (+4.4%)");
  await expect(page.locator("[data-change-summary]")).toContainText("up $8,000 (+4.4%)");
  expect(bodies).toHaveLength(1);
  // Only the diff is sent: no company, contact or notes.
  expect(bodies[0]).toContain("$188,000");
  expect(bodies[0]).not.toContain("Vantafield");
  expect(bodies[0]).not.toContain("Sofia");
  await page.goto("/settings/#ai");
  await expect(page.getByText("Offer explanation")).toBeVisible();
});

test("a summary with a number that isn't in the diff is not shown", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  await withKey(page);
  await mockTool(page, "explain_offer_change", { summary: "The base is now $250,000." });
  await page.goto(`/opportunity/?id=${idOf(doc, "Vantafield Security")}`);
  await page.getByRole("button", { name: "What Changed?" }).click();
  await expect(page.locator("[data-change-summary]")).toContainText("numbers that aren't in what you gave C3");
  await expect(page.locator("[data-change-summary]")).not.toContainText("$250,000");
});

test("the pay fairness check shows the gap, and only Hidden under Hide Comp", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${idOf(doc, "Vantafield Security")}`);
  const card = page.locator("[data-fairness]");
  await expect(card).toContainText("Below posted range by $2,000");
  await expect(card).toContainText("Above your walk-away by $8,000");
  await expect(card.getByRole("figure")).toHaveAccessibleName(/Offer/);
  await page.locator("#main").focus();
  await page.keyboard.press("Shift+H");
  await expect(card).toContainText("Hidden");
  await expect(card).not.toContainText("$");
  await expect(card.getByRole("figure")).toHaveCount(0);
});

test("demo: benefits explainer marks missing values and saves through the approval card, with no network calls", async ({ page }) => {
  const urls = external(page);
  await openInDemo(page, "Vantafield Security");
  await page.locator("#main").focus();
  await page.keyboard.press("Shift+H");
  await page.getByRole("button", { name: "Explain My Benefits" }).click();
  const dialog = page.getByRole("dialog", { name: /Explain my benefits/ });
  await dialog.getByRole("button", { name: "Use Sample Text" }).click();
  await dialog.getByRole("button", { name: "Explain Benefits" }).click();
  const result = dialog.locator("[data-benefits-result]");
  await expect(result.getByRole("table", { name: "Plan comparison, from your document" })).toBeVisible();
  await expect(result.getByRole("cell", { name: "Not in your document" }).first()).toBeVisible();
  await expect(result).toContainText("Not financial or medical advice. Confirm details with HR.");
  await dialog.locator("[data-approval-card]").getByRole("button", { name: "Apply" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator("main [data-benefits-result]")).toBeVisible();
  expect(urls).toEqual([]);
});

// ---------------------------------------------------------------------------
// Debriefs

test("demo: a debrief drafts thank-you notes per interviewer and proposes a next action, with no network calls", async ({ page }) => {
  const urls = external(page);
  await openInDemo(page, "Halcyon Grove Media");
  await page
    .getByRole("button", { name: /^Add Debrief/ })
    .first()
    .click();
  const form = page.locator("[data-debrief-form]");
  await form.getByLabel(/Your Notes/).fill("Good rapport with Marcus. My roadmap answer ran long.");
  await form.getByRole("radio", { name: /4/ }).check();
  await form.getByRole("button", { name: "Save and Summarize" }).click();
  const result = form.locator("[data-debrief-result]");
  await expect(result.getByRole("heading", { name: "Summary" })).toBeVisible();
  await expect(result.locator("[data-thank-you]")).toHaveCount(1);
  await expect(result.getByLabel("Note for Marcus Oyelaran")).toHaveValue(/Hi Marcus/);
  const approval = result.locator("[data-approval-card]");
  await expect(approval).toContainText("Send thank-you notes");
  await approval.getByRole("button", { name: "Apply" }).click();
  await expect(approval.getByText("Applied")).toBeVisible();
  expect(urls).toEqual([]);
});

test("without a key, a debrief saves the notes and rating only", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${idOf(doc, "Halcyon Grove Media")}`);
  await page
    .getByRole("button", { name: /^Add Debrief/ })
    .first()
    .click();
  const form = page.locator("[data-debrief-form]");
  await expect(form.getByRole("button", { name: "Save and Summarize" })).toHaveCount(0);
  await form.getByLabel(/Your Notes/).fill("Went well overall.");
  await form.getByRole("radio", { name: /5/ }).check();
  await form.getByRole("button", { name: "Save Debrief" }).click();
  await expect(page.getByText("Debrief: 5 of 5, great")).toBeVisible();
  await expect(page.getByText("Went well overall.")).toBeVisible();
});

// ---------------------------------------------------------------------------
// Reports

test("Reports shows six built-in reports, and the builder announces updates and shows a table", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/reports/");
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  await expect(page.locator("[data-builtin]")).toHaveCount(6);
  await page.getByLabel("Group By").selectOption("source");
  await expect(liveRegion(page)).toContainText("Report updated");
  const custom = page.locator("[data-custom-report]");
  await expect(custom).toContainText("by source");
  await custom.getByRole("button", { name: "Show Data Table" }).click();
  await expect(custom.getByRole("table")).toBeVisible();
  await expect(custom.locator("caption")).not.toBeEmpty();
});

test("demo: Reports makes no network calls", async ({ page }) => {
  const urls = external(page);
  await page.goto("/?demo=1");
  await page.getByRole("link", { name: "Reports" }).first().click();
  await expect(page.locator("[data-builtin]")).toHaveCount(6);
  await page.getByLabel("Measure").selectOption("response_rate");
  expect(urls).toEqual([]);
});

// ---------------------------------------------------------------------------
// Migration

test("a pre-v2 backup loads without data loss and is saved as v2 on the next change", async ({ page }) => {
  const v2 = seedDoc();
  const v1 = { ...v2, schemaVersion: 1 } as Record<string, unknown>;
  delete v1.onboardingTasks;
  for (const o of v2.opportunities) delete o.onboarding;
  v1.opportunities = v2.opportunities;
  await seedLocal(page, JSON.stringify(v1));
  await page.goto("/");
  await expect(page.locator("main h1")).toBeVisible();
  await page.locator("#main").focus();
  await page.keyboard.press("Shift+H");
  await expect.poll(async () => (await stored(page)).schemaVersion).toBe(2);
  const after = await stored(page);
  expect(after.opportunities).toHaveLength(v2.opportunities.length);
  expect(after.interviews).toHaveLength(v2.interviews.length);
  expect(after.onboardingTasks).toEqual([]);
});

// ---------------------------------------------------------------------------
// Keyboard

test("keyboard: accept an offer, complete the start dialog, mark two tasks done, build a report", async ({ page }) => {
  const doc = seedDoc();
  const id = idOf(doc, "Vantafield Security");
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${id}`);
  await expect(page.locator("main h1")).toBeVisible();
  await page.locator("#main").focus();

  await tabUntilFocused(page, page.getByRole("button", { name: /^Move To another stage/ }).first());
  await page.keyboard.press("Enter");
  const target = page.getByRole("menuitem", { name: "Offer Accepted" });
  // Wait for the menu to finish opening and focus its first item.
  await expect(page.locator("[role=menuitem]:focus")).toHaveCount(1);
  for (let i = 0; i < 30 && !(await target.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press("ArrowDown");
  await expect(target).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(page.getByRole("button", { name: "Go Back" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Continue Anyway" })).toBeFocused();
  await page.keyboard.press("Enter");

  const date = startDialog(page).getByLabel(/Start Date/);
  await expect(date).toBeFocused();
  await page.keyboard.type("01112027");
  await expect(date).toHaveValue("2027-01-11");
  // Tab steps through the date's month, day and year first.
  await tabUntilFocused(page, startDialog(page).getByLabel(/Work State/), 6);
  await expect(startDialog(page).getByLabel(/Work State/)).toHaveValue("WA");
  await tabUntilFocused(page, startDialog(page).getByRole("button", { name: "Accept Offer and Create Checklist" }), 6);
  await page.keyboard.press("Enter");
  await expect(startDialog(page)).toBeHidden();
  await expect(liveRegion(page)).toContainText("Checklist created with 13 tasks");

  const tab = page.getByRole("tab", { name: /Onboarding/ });
  // Focus goes back to the Move To button, not the page body.
  await expect(page.getByRole("button", { name: /^Move To another stage/ }).first()).toBeFocused();
  // Tabs use roving focus: Tab reaches the selected tab, arrows move between tabs.
  await tabUntilFocused(page, page.getByRole("tab", { name: "Overview" }), 120);
  await page.keyboard.press("ArrowRight");
  await expect(tab).toBeFocused();
  await expect(tab).toHaveAttribute("aria-selected", "true");
  for (const key of ["background", "nda"]) {
    const box = page.locator(`[data-task-key=${key}] input[type=checkbox]`);
    await tabUntilFocused(page, box, 120);
    await page.keyboard.press("Space");
    await expect(box).toBeChecked();
  }
  await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuetext", "2 of 13 tasks complete");

  await page.goto("/reports/");
  await expect(page.getByRole("heading", { level: 1, name: "Reports" })).toBeVisible();
  await page.locator("#main").focus();
  const groupBy = page.getByLabel("Group By");
  await tabUntilFocused(page, groupBy);
  // Typing a letter picks the matching option on a closed select on every platform.
  await page.keyboard.press("s");
  await expect(groupBy).toHaveValue("source");
  await expect(liveRegion(page)).toContainText("Report updated");
});

// ---------------------------------------------------------------------------
// Layout and motion

test.describe("layout", () => {
  for (const [label, size] of [
    ["320px", { width: 320, height: 720 }],
    ["200% zoom", { width: 640, height: 450 }],
  ] as const) {
    test(`onboarding, the comp panels and Reports fit at ${label}`, async ({ page }) => {
      const doc = seedDoc();
      await seedLocal(page, doc);
      await page.setViewportSize(size);
      const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(size.width);

      await page.goto(`/opportunity/?id=${idOf(doc, "Northwind Outfitters")}&tab=onboarding`);
      await expect(page.getByRole("progressbar")).toBeVisible();
      await page.locator("[data-task-key=background] summary").click();
      await fits();

      await page.goto(`/opportunity/?id=${idOf(doc, "Vantafield Security")}`);
      await page.getByRole("button", { name: "What Changed?" }).click();
      await expect(page.locator("[data-fairness]")).toBeVisible();
      await fits();

      await page.goto("/reports/");
      await page.locator("[data-builtin]").first().getByRole("button", { name: "Show Data Table" }).click();
      await fits();
    });
  }
});

test("reduced motion: the progress bar doesn't animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const doc = seedDoc();
  await seedLocal(page, doc);
  await page.goto(`/opportunity/?id=${idOf(doc, "Northwind Outfitters")}&tab=onboarding`);
  const duration = await page.locator("[role=progressbar] > div").evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(duration).toBe("0s");
});

// ---------------------------------------------------------------------------
// axe

for (const scheme of ["light", "dark"] as const) {
  test.describe(`axe, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("the onboarding tab, with a task open and an error shown", async ({ page }) => {
      const doc = seedDoc();
      await seedLocal(page, doc);
      await page.goto(`/opportunity/?id=${idOf(doc, "Northwind Outfitters")}&tab=onboarding`);
      await expect(page.getByRole("progressbar")).toBeVisible();
      const row = page.locator("[data-task-key=background]");
      await row.locator("summary").click();
      await row.getByLabel("Notes").fill("123-45-6789");
      await row.getByRole("button", { name: "Save Task" }).click();
      await expect(row.getByText(SSN_MESSAGE)).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("the pre-check and the start dialog", async ({ page }) => {
      const doc = seedDoc();
      await seedLocal(page, doc);
      await page.goto(`/opportunity/?id=${idOf(doc, "Vantafield Security")}`);
      await openMoveMenu(page);
      await expect(page.locator("[data-precheck]")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await page.getByRole("button", { name: "Continue Anyway" }).click();
      await expect(startDialog(page)).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("the fairness card and the What Changed? panel", async ({ page }) => {
      const doc = seedDoc();
      await seedLocal(page, doc);
      await page.goto(`/opportunity/?id=${idOf(doc, "Vantafield Security")}`);
      await page.getByRole("button", { name: "What Changed?" }).click();
      await expect(page.locator("[data-fairness]")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("the benefits result and the debrief form and result", async ({ page }) => {
      await openInDemo(page, "Vantafield Security");
      await page.locator("#main").focus();
      await page.keyboard.press("Shift+H");
      await page.getByRole("button", { name: "Explain My Benefits" }).click();
      const dialog = page.getByRole("dialog", { name: /Explain my benefits/ });
      await dialog.getByRole("button", { name: "Use Sample Text" }).click();
      await dialog.getByRole("button", { name: "Explain Benefits" }).click();
      await expect(dialog.locator("[data-benefits-result]")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await page.keyboard.press("Escape");

      await openInDemo(page, "Halcyon Grove Media");
      await page
        .getByRole("button", { name: /^Add Debrief/ })
        .first()
        .click();
      const form = page.locator("[data-debrief-form]");
      await expect(form).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await form.getByLabel(/Your Notes/).fill("Went well.");
      await form.getByRole("button", { name: "Save and Summarize" }).click();
      await expect(form.locator("[data-debrief-result]")).toBeVisible();
      // Let the button finish its transition back from the loading state before checking contrast.
      await page.mouse.move(0, 0);
      await expect(form.getByRole("button", { name: "Save and Summarize" })).toHaveCSS("opacity", "1");
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("Reports with a data table shown", async ({ page }) => {
      await seedLocal(page, seedDoc());
      await page.goto("/reports/");
      await page.locator("[data-builtin]").first().getByRole("button", { name: "Show Data Table" }).click();
      await page.locator("[data-custom-report]").getByRole("button", { name: "Show Data Table" }).click();
      await expect(page.getByRole("table")).toHaveCount(2);
      expect(await seriousViolations(page)).toEqual([]);
    });
  });
}

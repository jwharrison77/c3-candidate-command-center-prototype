import { expect, test } from "@playwright/test";
import { liveRegion, readStoredDoc, seedDoc, seedLocal } from "./helpers";

test("the dashboard shows what needs attention, metrics, needs, trends and compliance", async ({ page }) => {
  await page.goto("/team/");
  await expect(page.getByRole("heading", { level: 1, name: "Hiring dashboard" })).toBeVisible();
  const attention = page.locator("#attention");
  await expect(attention.getByRole("link", { name: "Form W-9 received" })).toBeVisible();
  await expect(attention).toContainText("Days Overdue");
  await expect(attention).toContainText("Compliance");

  // Period buttons change the hires metric.
  await page.getByRole("button", { name: "Last 12 Months" }).click();
  await expect(page.getByRole("button", { name: "Last 12 Months" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Hires, Last 12 Months")).toBeVisible();

  await expect(page.locator("#needs")).toContainText("Past Target Start");

  // The chart has a table view with the same numbers.
  await page.getByRole("button", { name: "Days to Fill" }).click();
  await expect(page.getByRole("heading", { name: "Average days to fill" })).toBeVisible();
  await page.getByRole("button", { name: "Show as Table" }).click();
  await expect(page.locator("#trends table tbody tr")).toHaveCount(12);

  // Compliance items can be marked done, and that's kept for the tab.
  const posters = page.locator("#compliance li", { hasText: "Labor law posters updated" });
  await posters.getByRole("button", { name: /Mark Done/ }).click();
  await expect(liveRegion(page)).toHaveText("Labor law posters updated marked done");
  await page.reload();
  await expect(page.locator("#compliance li", { hasText: "Labor law posters updated" }).getByRole("button", { name: /Mark Not Done/ })).toBeVisible();
});

test("an attention item links to the hire's open checklist, where tasks can be checked off", async ({ page }) => {
  await page.goto("/team/");
  await page.locator("#attention").getByRole("link", { name: "Form I-9 Section 2 verified" }).click();
  await expect(page).toHaveURL(/\/team\/onboarding\/#hire-hire-jordan$/);
  const jordan = page.locator("#hire-hire-jordan");
  await expect(jordan.getByRole("button", { name: "Hide Checklist" })).toBeVisible();
  await expect(jordan).toContainText("12 of 19");

  await jordan.getByRole("checkbox", { name: /Form I-9 Section 2 verified/ }).check();
  await expect(liveRegion(page)).toHaveText("Form I-9 Section 2 verified: done");
  await expect(jordan).toContainText("13 of 19");
});

test("adding a contractor builds the contractor checklist: a W-9, no I-9", async ({ page }) => {
  await page.goto("/team/onboarding/");
  await expect(page.getByRole("heading", { level: 1, name: "Onboarding" })).toBeVisible();
  await page.getByRole("button", { name: "Add New Hire" }).click();
  const form = page.locator("#new-hire");
  await form.getByRole("button", { name: "Add New Hire" }).click();
  await expect(form.getByLabel("Name (required)")).toBeFocused();
  await expect(form.getByText("Enter the new hire's name.")).toBeVisible();

  await form.getByLabel("Name (required)").fill("Test Contractor");
  await form.getByLabel("Role (required)").fill("Analyst");
  await form.getByLabel("Department (required)").fill("Finance");
  await form.getByLabel("Manager (required)").fill("Grant Holloway");
  await form.getByLabel("Worker Type").selectOption("contractor");
  await form.getByRole("button", { name: "Add New Hire" }).click();
  await expect(liveRegion(page)).toHaveText("Added Test Contractor with 12 checklist tasks");

  const card = page.locator("li[id^=hire-]", { hasText: "Test Contractor" });
  await expect(card.getByRole("button", { name: "Hide Checklist" })).toBeVisible();
  await expect(card).toContainText("Form W-9 received");
  await expect(card).not.toContainText("I-9 Section");

  await page.getByRole("button", { name: "Contractors", exact: true }).click();
  await expect(page.locator("li[id^=hire-]")).toHaveCount(3);
});

test("the workspace switch moves between the job search and the demo, without touching job search data", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  const before = await (async () => {
    await page.goto("/");
    return readStoredDoc(page);
  })();
  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "Hiring Team (Demo)" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Hiring dashboard" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Onboarding" })).toBeVisible();
  // Job search shortcuts are off here.
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog")).toBeHidden();

  await page.getByRole("navigation", { name: "Workspace" }).getByRole("link", { name: "My Job Search" }).click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  expect(await readStoredDoc(page)).toBe(before);
});

test.describe("phones", () => {
  test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

  test("team pages fit at 320px and the tab bar links back to the job search", async ({ page }) => {
    for (const url of ["/team/", "/team/onboarding/"]) {
      await page.goto(url);
      await expect(page.locator("main h1")).toBeVisible();
      const show = page.getByRole("button", { name: "Show Checklist" });
      if (await show.count()) await show.first().click();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
    const tabs = page.locator("nav[aria-label=Main]:visible").getByRole("link");
    await expect(tabs).toHaveText(["Dashboard", "Onboarding", "Job Search"]);
  });

  test("Settings opens the Hiring Team demo on phones", async ({ page }) => {
    await page.goto("/settings/");
    await page.getByRole("link", { name: "Open Hiring Team Demo" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Hiring dashboard" })).toBeVisible();
  });
});

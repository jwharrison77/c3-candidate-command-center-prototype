import { expect, test } from "@playwright/test";
import { card, column, expectVisibleFocus, liveRegion, tabTo } from "./helpers";

test("create, move to Interviewing, schedule an interview, open detail: keyboard only", async ({ page }) => {
  await page.goto("/pipeline/");
  await expect(page.getByRole("heading", { name: "Pipeline", exact: true })).toBeVisible();

  // 1. Create with the command bar
  await page.keyboard.press("n");
  await expect(page.getByRole("combobox", { name: "Search actions and opportunities" })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter"); // "New Opportunity" is the first action
  await expect(page.getByLabel("Company (required)")).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.type("Keyco");
  await page.keyboard.press("Tab");
  await expectVisibleFocus(page);
  await page.keyboard.type("Staff PM");
  await page.keyboard.press("Enter");
  await expect(liveRegion(page)).toHaveText("Saved Keyco");
  await expect(column(page, "applied").locator("article", { hasText: "Keyco" })).toBeVisible();

  // 2. Move to Interviewing with the card menu
  await tabTo(page, (n) => n === "Move Keyco to another stage");
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.locator('[role="menuitem"]:focus')).toHaveCount(1);
  await expectVisibleFocus(page);
  await page.keyboard.type("Int"); // typeahead
  await expect(page.locator('[role="menuitem"]:focus')).toHaveText("Interviewing");
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(liveRegion(page)).toHaveText("Keyco moved to Interviewing");
  await expect(column(page, "interviewing").locator("article", { hasText: "Keyco" })).toBeVisible();
  await expect(card(page, "Keyco").getByRole("button", { name: /to another stage$/ })).toBeFocused();
  await expectVisibleFocus(page);

  // 3. Schedule an interview from the command bar
  await page.keyboard.press("n");
  await expect(page.getByRole("combobox", { name: "Search actions and opportunities" })).toBeFocused();
  await page.keyboard.type("schedule");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Search opportunities" })).toBeFocused();
  await page.keyboard.type("Keyco");
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Start (required)")).toBeFocused();
  await expectVisibleFocus(page);
  await tabTo(page, (n) => n === "Schedule Interview");
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(liveRegion(page)).toHaveText("Interview scheduled with Keyco");
  await expect(card(page, "Keyco")).toContainText(/E[SD]T/); // next interview date on the card

  // 4. Open the detail sheet; focus returns to the trigger on close
  await expect(card(page, "Keyco").getByRole("button", { name: /to another stage$/ })).toBeFocused();
  // Card tab order: drag handle, card menu, then the title button.
  await page.keyboard.press("Tab");
  await expect(card(page, "Keyco").locator("h3 button")).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: /Keyco/ });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText("Round 1 of 3")).toBeVisible();
  await expect(sheet.getByRole("listitem").filter({ hasText: /Zoom/ })).toBeVisible();
  await page.keyboard.press("Tab");
  await expectVisibleFocus(page);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(card(page, "Keyco").locator("h3 button")).toBeFocused();
});

test("skip link and nav are keyboard reachable", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await expectVisibleFocus(page);
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

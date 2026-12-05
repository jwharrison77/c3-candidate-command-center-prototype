import { expect, test } from "@playwright/test";
import { focusSettled, liveRegion, tabTo, tabUntilFocused } from "./helpers";

test("opens with N, Ctrl+K and Cmd+K, not while typing", async ({ page }) => {
  await page.goto("/pipeline/?demo=1");
  await expect(page.getByRole("heading", { name: "Pipeline", exact: true })).toBeVisible();
  const dialog = page.getByRole("dialog");
  await page.keyboard.press("n");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Meta+k");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  // Typing "n" into a field must not open it
  await page.goto("/settings/?demo=1");
  await page.getByLabel("Going Quiet After (Days)").focus();
  await page.keyboard.press("n");
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("create an opportunity and log an event without a mouse", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();

  await page.keyboard.press("n");
  await expect(page.getByRole("combobox", { name: "Search actions and opportunities" })).toBeFocused();
  await page.keyboard.type("new opp");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Company (required)")).toBeFocused();
  await page.keyboard.type("Keyboardia");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Senior PM");
  await page.keyboard.press("Enter");
  await expect(liveRegion(page)).toHaveText("Saved Keyboardia");
  await expect(page.getByRole("dialog")).toBeHidden();
  await focusSettled(page);

  await page.keyboard.press("n");
  await expect(page.getByRole("combobox", { name: "Search actions and opportunities" })).toBeFocused();
  await page.keyboard.type("log event");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Search opportunities" })).toBeFocused();
  await page.keyboard.type("Keyboardia");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Event Type (required)")).toBeFocused();
  await tabUntilFocused(page, page.getByLabel("Summary"));
  await page.keyboard.type("Recruiter replied with times");
  await tabTo(page, (n) => n === "Log Event");
  await page.keyboard.press("Enter");
  await expect(liveRegion(page)).toHaveText("Logged email for Keyboardia");

  // Email from the employer puts the ball in my court; it shows in Today
  await expect(page.locator("#your-move")).toContainText("Keyboardia");
  await expect(page.locator("#recent-activity")).toContainText("Recruiter replied with times");
});

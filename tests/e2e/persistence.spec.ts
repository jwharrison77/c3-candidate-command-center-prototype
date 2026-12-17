import { expect, test } from "@playwright/test";
import { card, column, liveRegion } from "./helpers";

test("create, edit, move and close persist across reloads", async ({ page }) => {
  await page.goto("/pipeline/");
  await page.getByRole("button", { name: "New Opportunity" }).click();
  await page.getByLabel("Company (required)").fill("Persistco");
  await page.getByLabel("Role Title (required)").fill("Product Lead");
  await page.getByRole("button", { name: "Add opportunity" }).click();
  await expect(liveRegion(page)).toHaveText("Saved Persistco");

  await page.reload();
  await expect(column(page, "applied").locator("article", { hasText: "Persistco" })).toBeVisible();

  // Edit in the detail page
  await card(page, "Persistco").locator("h3 button").click();
  await page.getByRole("dialog").getByRole("link", { name: "Open full page" }).click();
  await expect(page).toHaveURL(/\/opportunity\/\?id=/);
  await page.getByLabel("Location").fill("Remote, US");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(liveRegion(page)).toHaveText("Saved changes to Persistco");
  await page.reload();
  await expect(page.getByLabel("Location")).toHaveValue("Remote, US");

  // Move
  await page.goto("/pipeline/");
  await card(page, "Persistco").getByRole("button", { name: /to another stage$/ }).click();
  await page.getByRole("menuitem", { name: "Interviewing" }).click();
  await expect(liveRegion(page)).toHaveText("Persistco moved to Interviewing");
  await page.reload();
  await expect(column(page, "interviewing").locator("article", { hasText: "Persistco" })).toBeVisible();

  // Close (needs a reason)
  await card(page, "Persistco").getByRole("button", { name: /to another stage$/ }).click();
  await page.getByRole("menuitem", { name: "Closed" }).click();
  const dialog = page.getByRole("dialog", { name: /Close Persistco/ });
  await dialog.getByRole("button", { name: "Close Opportunity" }).click();
  await expect(dialog.getByText("Choose why this opportunity is closed.")).toBeVisible();
  await dialog.getByLabel("Closed Reason (required)").selectOption("Ghosted");
  await dialog.getByRole("button", { name: "Close Opportunity" }).click();
  await expect(liveRegion(page)).toHaveText("Persistco moved to Closed. Next Move set to No Action Needed");

  await page.reload();
  await page.getByRole("tab", { name: /Closed/ }).click();
  await expect(column(page, "closed").locator("article", { hasText: "Persistco" })).toBeVisible();
  await card(page, "Persistco").locator("h3 button").click();
  await expect(page.getByRole("dialog").getByText("Closed reason: Ghosted")).toBeVisible();
});

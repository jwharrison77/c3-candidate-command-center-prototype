import { expect, test } from "@playwright/test";
import { card, column, liveRegion, openFullPage } from "./helpers";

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
  const main = await openFullPage(page);
  await expect(page).toHaveURL(/\/opportunity\/\?id=/);
  const location = main.getByLabel("Location");
  await location.fill("Remote, US");
  await expect(location).toHaveValue("Remote, US");
  const save = main.getByRole("button", { name: "Save Changes" });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(liveRegion(page)).toHaveText("Saved changes to Persistco");
  await page.reload();
  await expect(page.getByRole("main").getByLabel("Location")).toHaveValue("Remote, US");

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

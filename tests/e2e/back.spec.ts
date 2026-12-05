import { expect, test } from "@playwright/test";
import { seedDoc, seedLocal } from "./helpers";

test("Back returns to the page you came from, named for it", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  const marigold = doc.opportunities.find((o) => o.company === "Marigold Fintech")!;

  // From Compare Pay, Back returns to Pay (with that opportunity's card linked).
  await page.goto("/pay/");
  await page.locator(`#pay-${marigold.id}`).getByRole("link", { name: /Marigold Fintech/ }).click();
  const back = page.getByRole("link", { name: /^Back to / });
  await expect(back).toHaveText("Back to Pay");
  await back.click();
  await expect(page.getByRole("heading", { level: 1, name: "Compare pay" })).toBeVisible();

  // From Today.
  await page.getByRole("link", { name: "Today" }).first().click();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await page.goto(`/opportunity/?id=${marigold.id}`);
  await expect(back).toHaveText("Back to Today");

  // Reloading keeps the same Back.
  await page.reload();
  await expect(back).toHaveText("Back to Today");
});

test("from one opportunity to another, Back names the first", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  const [a, b] = doc.opportunities.filter((o) => o.company === "Marigold Fintech" || o.company === "Vantafield Security");
  await page.goto(`/opportunity/?id=${a.id}`);
  await expect(page.getByRole("heading", { level: 1, name: a.company })).toBeVisible();
  await page.goto(`/opportunity/?id=${b.id}`);
  await expect(page.getByRole("link", { name: `Back to ${a.company}` })).toBeVisible();
});

test("a fresh tab falls back to the Pipeline", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  const marigold = doc.opportunities.find((o) => o.company === "Marigold Fintech")!;
  await page.goto(`/opportunity/?id=${marigold.id}`);
  const back = page.getByRole("link", { name: "Back to Pipeline" });
  await expect(back).toBeVisible();
  await back.click();
  await expect(page).toHaveURL(/\/pipeline\/$/);
});

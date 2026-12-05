import { expect, test } from "@playwright/test";
import { card, column, liveRegion } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.goto("/pipeline/?demo=1");
  await expect(column(page, "interviewing")).toBeVisible();
});

test("Move to menu moves a card and announces it", async ({ page }) => {
  await card(page, "Copperpine").getByRole("button", { name: /to another stage$/ }).click();
  await page.getByRole("menuitem", { name: "Applied / Submitted" }).click();
  await expect(liveRegion(page)).toHaveText("Copperpine Software moved to Applied / Submitted");
  await expect(column(page, "applied").locator("article", { hasText: "Copperpine" })).toBeVisible();
  await expect(column(page, "contacted").locator("article", { hasText: "Copperpine" })).toHaveCount(0);
});

test("mouse drag moves a card and announces it", async ({ page }) => {
  const handle = card(page, "Pebblewise").getByRole("button", { name: /Drag Pebblewise/ });
  const target = column(page, "screening");
  await handle.scrollIntoViewIfNeeded();
  const from = await handle.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("no boxes");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 10, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 15 });
  await page.mouse.up();
  await expect(liveRegion(page)).toHaveText("Pebblewise Education moved to Recruiter Screening");
  await expect(column(page, "screening").locator("article", { hasText: "Pebblewise" })).toBeVisible();
});

test("keyboard-only drag moves a card, announces it, and keeps focus", async ({ page }) => {
  const handle = card(page, "Pebblewise").getByRole("button", { name: /Drag Pebblewise/ });
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(page.locator("[id^=DndLiveRegion]")).toContainText("Picked up");
  // dnd-kit attaches its arrow-key listener on the next tick after pickup.
  await page.waitForTimeout(50);
  const dndLive = page.locator("[id^=DndLiveRegion]");
  await page.keyboard.press("ArrowRight");
  await expect(dndLive).toContainText("is over Recruiter Screening");
  await page.keyboard.press("ArrowRight");
  await expect(dndLive).toContainText("is over Interviewing");
  await page.keyboard.press("Space");
  await expect(liveRegion(page)).toHaveText("Pebblewise Education moved to Interviewing");
  await expect(column(page, "interviewing").locator("article", { hasText: "Pebblewise" })).toBeVisible();
  // Celebration on entering Interviewing
  await expect(card(page, "Pebblewise").getByText("Nice! Interviewing")).toBeVisible();
  // Focus returns to the moved card's drag handle
  await expect(card(page, "Pebblewise").getByRole("button", { name: /Drag Pebblewise/ })).toBeFocused();
});

test("Escape cancels a keyboard drag", async ({ page }) => {
  const handle = card(page, "Pebblewise").getByRole("button", { name: /Drag Pebblewise/ });
  await handle.focus();
  await page.keyboard.press("Space");
  await expect(page.locator("[id^=DndLiveRegion]")).toContainText("Picked up");
  // dnd-kit attaches its arrow-key listener on the next tick after pickup.
  await page.waitForTimeout(50);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Escape");
  await expect(column(page, "applied").locator("article", { hasText: "Pebblewise" })).toBeVisible();
});

test("Prospecting column is collapsed by default and expands", async ({ page }) => {
  const toggle = page.getByRole("button", { name: /Prospecting/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(column(page, "watching")).toHaveCount(0);
  await toggle.click();
  await expect(column(page, "watching").locator("article", { hasText: "Bramblecrest" })).toBeVisible();
});

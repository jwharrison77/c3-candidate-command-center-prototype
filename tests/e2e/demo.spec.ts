import { expect, test } from "@playwright/test";
import { card, column, liveRegion } from "./helpers";

test("demo mode never writes to localStorage", async ({ page }) => {
  // Record every localStorage write made by the app.
  await page.addInitScript(() => {
    const w = window as unknown as { __lsWrites: string[] };
    w.__lsWrites = [];
    const proto = Storage.prototype;
    for (const m of ["setItem", "removeItem", "clear"] as const) {
      const orig = proto[m] as (...a: unknown[]) => unknown;
      (proto as unknown as Record<string, unknown>)[m] = function (this: Storage, ...args: unknown[]) {
        if (this === window.localStorage) w.__lsWrites.push(`${m}:${String(args[0] ?? "")}`);
        return orig.apply(this, args);
      };
    }
  });
  await page.goto("/pipeline/?demo=1");
  await expect(page.getByRole("region", { name: "Demo mode" })).toContainText("Demo data. Changes aren't saved.");

  // Do a bit of everything that would normally save.
  await card(page, "Copperpine").getByRole("button", { name: /to another stage$/ }).click();
  await page.getByRole("menuitem", { name: "Applied / Submitted" }).click();
  await expect(liveRegion(page)).toHaveText(/moved to Applied/);
  await page.getByRole("button", { name: "New Opportunity" }).click();
  await page.getByLabel("Company (required)").fill("Demo Temp Co");
  await page.getByLabel("Role Title (required)").fill("PM");
  await page.getByRole("button", { name: "Add opportunity" }).click();
  await page.getByRole("switch", { name: "Hide Comp" }).click();
  await page.goto("/settings/");
  await page.getByLabel("Dark").check();
  await page.getByLabel("Going Quiet After (Days)").fill("9");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Export JSON" }).click();

  const result = await page.evaluate(() => ({
    writes: (window as unknown as { __lsWrites: string[] }).__lsWrites,
    length: localStorage.length,
  }));
  expect(result.writes).toEqual([]);
  expect(result.length).toBe(0);
});

test("banner, Reset Demo restores the seed, Exit Demo returns to real data", async ({ page }) => {
  await page.goto("/pipeline/?demo=1");
  await expect(page.getByRole("tab", { name: "Active (13)" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Placed (2)" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Closed (3)" })).toBeVisible();

  await card(page, "Copperpine").getByRole("button", { name: /to another stage$/ }).click();
  await page.getByRole("menuitem", { name: "Rejected" }).click();
  await page.getByRole("button", { name: "New Opportunity" }).click();
  await page.getByLabel("Company (required)").fill("Demo Temp Co");
  await page.getByLabel("Role Title (required)").fill("PM");
  await page.getByRole("button", { name: "Add opportunity" }).click();
  await expect(page.getByRole("tab", { name: "Active (13)" })).toBeVisible(); // -1 +1
  await expect(page.getByRole("tab", { name: "Closed (4)" })).toBeVisible();

  // Demo survives a reload within the tab (and re-seeds)
  await page.getByRole("button", { name: "Reset Demo" }).click();
  await expect(liveRegion(page)).toHaveText("Demo data reset.");
  await expect(page.getByRole("tab", { name: "Closed (3)" })).toBeVisible();
  await expect(card(page, "Demo Temp Co")).toHaveCount(0);
  await expect(column(page, "contacted").locator("article", { hasText: "Copperpine" })).toBeVisible();

  await page.getByRole("button", { name: "Exit Demo" }).click();
  await expect(page.getByRole("region", { name: "Demo mode" })).toBeHidden();
  await expect(page).not.toHaveURL(/demo=1/);
  await expect(page.getByRole("tab", { name: "Active (0)" })).toBeVisible();
});

test("demo mode can be switched on from Settings", async ({ page }) => {
  await page.goto("/settings/");
  await page.getByRole("switch", { name: "Demo mode" }).click();
  await expect(page.getByRole("region", { name: "Demo mode" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Demo mode" })).toBeVisible();
});

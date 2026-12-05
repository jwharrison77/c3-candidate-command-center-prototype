import { expect, test } from "@playwright/test";
import { seedDoc, seedLocal } from "./helpers";

test.use({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });

test("the phone header is one compact row and the demo banner scrolls away", async ({ page }) => {
  await page.goto("/pipeline/?demo=1");
  await expect(page.locator("main h1")).toBeVisible();
  const header = page.locator("header");
  // One row: a 44px control plus padding (it was two rows and about 120px).
  expect((await header.boundingBox())!.height).toBeLessThanOrEqual(72);
  await expect(page.getByRole("button", { name: "Quick Add or Search" }).locator("span.truncate")).toHaveText(/Search$/);

  // Hide Comp is an icon switch on phones.
  const hide = page.getByRole("switch", { name: "Hide Comp" });
  await expect(hide).toHaveAttribute("aria-checked", "true");
  await hide.click();
  await expect(hide).toHaveAttribute("aria-checked", "false");

  // The demo banner isn't pinned under the header.
  await page.mouse.wheel(0, 600);
  await expect(page.getByRole("region", { name: "Demo mode" })).not.toBeInViewport();
  await expect(header).toBeInViewport();
});

test("tab labels fit, Pipeline tabs share one row, and taps hit 44px targets", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/pipeline/");
  await expect(page.locator("main h1")).toBeVisible();
  const tabLinks = page.locator("nav[aria-label=Main]:visible a");
  for (const link of await tabLinks.all()) {
    const fits = await link.evaluate((a) => [...a.querySelectorAll("span")].every((s) => s.getBoundingClientRect().width <= a.getBoundingClientRect().width));
    expect(fits, (await link.textContent()) ?? "tab").toBe(true);
  }
  const tabs = page.getByRole("tab");
  const tops = await Promise.all((await tabs.all()).map(async (t) => (await t.boundingBox())!.y));
  expect(new Set(tops).size).toBe(1);
  for (const t of await tabs.all()) expect((await t.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect((await page.locator("article h3 button").first().boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

test("the command bar search uses 16px text so phones don't zoom in", async ({ page }) => {
  await page.goto("/?demo=1");
  await page.getByRole("button", { name: "Quick Add or Search" }).click();
  const input = page.getByRole("combobox", { name: "Search actions and opportunities" });
  await expect(input).toBeFocused();
  expect(await input.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(16);
  // Measured once the dialog's open animation has finished.
  await expect.poll(async () => Math.round((await input.locator("xpath=..").boundingBox())!.height)).toBeGreaterThanOrEqual(44);
});

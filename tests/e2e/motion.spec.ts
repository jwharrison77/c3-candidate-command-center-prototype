import { expect, test } from "@playwright/test";
import { card } from "./helpers";

test.use({ reducedMotion: "reduce" });

test("no transitions or animations run with prefers-reduced-motion", async ({ page }) => {
  await page.goto("/pipeline/?demo=1");
  const c = card(page, "Pebblewise");
  await expect(c).toBeVisible();
  const style = await c.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { anim: cs.animationName, dur: cs.transitionDuration };
  });
  expect(style.anim).toBe("none");
  expect(style.dur).toBe("0s");

  // Celebration becomes a static badge
  await c.getByRole("button", { name: /to another stage$/ }).click();
  await page.getByRole("menuitem", { name: "Interviewing" }).click();
  const badge = card(page, "Pebblewise").getByText("Nice! Interviewing");
  await expect(badge).toBeVisible();
  expect(await badge.evaluate((el) => getComputedStyle(el.closest("span")!).animationName)).toBe("none");

  // Sheet opens without animation
  await card(page, "Pebblewise").locator("h3 button").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(
    await page.getByRole("dialog").evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
});

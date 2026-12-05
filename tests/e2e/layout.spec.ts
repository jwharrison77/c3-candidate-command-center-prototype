import { expect, test } from "@playwright/test";
import { buildSeed } from "../../src/lib/seed";

const detailId = buildSeed().opportunities.find((o) => o.company === "Halcyon Grove Media")!.id;
const PATHS = ["/", "/pipeline/", "/interviews/", "/pay/", "/resumes/", "/settings/", `/opportunity/?id=${detailId}&`];

// 320 CSS px wide, and 1280 px at 200% zoom (= 640 CSS px).
for (const [label, width, scale] of [["320px", 320, 1], ["200% zoom", 640, 2]] as const) {
  test.describe(label, () => {
    test.use({ viewport: { width, height: 800 }, deviceScaleFactor: scale });
    for (const p of PATHS) {
      test(`no horizontal page scroll on ${p}`, async ({ page }) => {
        await page.goto(`${p}${p.includes("?") ? "" : "?"}demo=1`);
        await expect(page.locator("main h1")).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
        // Nothing in main pokes past the viewport edge.
        const clipped = await page.evaluate(
          (w) =>
            [...document.querySelectorAll("main *")]
              .filter((el) => {
                const r = el.getBoundingClientRect();
                return r.width > 0 && r.right > w + 1 && !el.closest(".sr-only");
              })
              .map((el) => el.tagName),
          width,
        );
        expect(clipped).toEqual([]);
      });
    }
    test("pipeline is a stage-grouped list with bottom tab bar", async ({ page }) => {
      await page.goto("/pipeline/?demo=1");
      await expect(page.getByRole("heading", { name: "Watching" })).toBeVisible();
      await expect(page.getByRole("button", { name: /Drag/ })).toHaveCount(0);
      await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Interviews" })).toBeVisible();
    });
  });
}

test("desktop rail collapses to icons, remembers it, and keeps names for assistive tech", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/pipeline/");
  const rail = page.locator("#app-rail");
  const before = (await rail.boundingBox())!.width;
  await page.getByRole("button", { name: "Collapse Sidebar" }).click();
  await expect(page.getByRole("button", { name: "Expand Sidebar" })).toBeFocused();
  await expect(page.locator("#app-live-region")).toHaveText("Sidebar collapsed");
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeLessThan(before / 2);
  // Links keep their accessible names and current-page state.
  const nav = rail.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Pipeline" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Settings" })).toHaveAttribute("title", "Settings");
  // The board gains the width.
  const col = page.locator('section[data-stage-id="applied"]');
  const widthCollapsed = (await col.boundingBox())!.width;

  // Persisted across reloads without a flash of the expanded rail.
  await page.reload();
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeLessThan(before / 2);
  await expect(page.locator("html")).toHaveAttribute("data-rail", "collapsed");

  await page.getByRole("button", { name: "Expand Sidebar" }).click();
  await expect.poll(async () => (await rail.boundingBox())!.width).toBe(before);
  expect((await col.boundingBox())!.width).toBeLessThan(widthCollapsed);
});

test("collapsing the rail in demo mode does not write to storage", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/?demo=1");
  await page.getByRole("button", { name: "Collapse Sidebar" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-rail", "collapsed");
  expect(await page.evaluate(() => localStorage.getItem("c3.prefs.v1"))).toBeNull();
});

import { expect, test } from "@playwright/test";
import { buildSeed } from "../../src/lib/seed";

const detailId = buildSeed().opportunities.find((o) => o.company === "Halcyon Grove Media")!.id;
const PATHS = ["/", "/pipeline/", "/interviews/", "/resumes/", "/settings/", `/opportunity/?id=${detailId}&`];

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

import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { buildSeed } from "../../src/lib/seed";

const detailId = buildSeed().opportunities.find((o) => o.company === "Quillfeather Health")!.id;
const rejectedId = buildSeed().opportunities.find((o) => o.company === "Kestrel Bay Foods")!.id;
const PAGES: [string, string][] = [
  ["Today", "/?demo=1"],
  ["Pipeline", "/pipeline/?demo=1"],
  ["Opportunity detail", `/opportunity/?id=${detailId}&demo=1`],
  ["Opportunity detail (rejected, No Action Needed)", `/opportunity/?id=${rejectedId}&demo=1`],
  ["Interviews", "/interviews/?demo=1"],
  ["Pay", "/pay/?demo=1"],
  ["Resumes", "/resumes/?demo=1"],
  ["Settings", "/settings/?demo=1"],
  ["Today (empty)", "/"],
  ["Hiring dashboard", "/team/"],
  ["Hiring dashboard, hiring needs", "/team/#needs"],
  ["Hiring dashboard, compliance", "/team/#compliance"],
  ["Onboarding", "/team/onboarding/#hire-hire-jordan"],
  ["Requisitions", "/team/requisitions/"],
  ["State rules", "/team/state-rules/"],
  ["People", "/team/people/"],
  ["Requisition", "/team/requisition/?id=req-csr"],
];

async function seriousViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).slice(0, 5).join(" | ")}`);
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    for (const [name, url] of PAGES) {
      test(`${name} has no serious or critical axe violations`, async ({ page }) => {
        await page.goto(url);
        await expect(page.locator("main h1")).toBeVisible();
        await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /dark/ : /^(?!.*dark)/);
        expect(await seriousViolations(page)).toEqual([]);
      });
    }

    test("dashboard metric graphs and their table view have no serious violations", async ({ page }) => {
      await page.goto("/team/#metrics");
      await expect(page.locator("main h1")).toBeVisible();
      const metrics = page.getByRole("region", { name: "Metrics" });
      await metrics.getByRole("button", { name: "Graphs" }).click();
      await expect(metrics.getByRole("meter", { name: "Offer acceptance" })).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await metrics.getByRole("button", { name: "Show as Table" }).click();
      await expect(metrics.getByRole("table").first()).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("a metric's How It's Calculated popover has no serious violations", async ({ page }) => {
      await page.goto("/team/#metrics");
      const metrics = page.getByRole("region", { name: "Metrics" });
      await metrics.getByRole("button", { name: "Graphs" }).click();
      await metrics.getByRole("button", { name: "How Open positions by health is calculated" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.waitForTimeout(250);
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("the notes dialog with a share warning has no serious violations", async ({ page }) => {
      await page.goto("/team/requisition/?id=req-csr");
      await expect(page.locator("main h1")).toBeVisible();
      await page.getByRole("button", { name: /^Notes \(1\) for / }).first().click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Share With").selectOption("Sam Reyes");
      await expect(dialog).toContainText("can't open this candidate");
      await page.waitForTimeout(250);
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("Compare Pay with comp shown and every section open has no serious violations", async ({ page }) => {
      await page.goto("/pay/?demo=1");
      await expect(page.locator("main h1")).toBeVisible();
      await page.getByRole("switch", { name: "Hide Comp" }).click();
      const show = page.getByRole("button", { name: "Show Breakdown" });
      await expect(show.first()).toBeVisible();
      while (await show.count()) await show.first().click();
      await page.getByRole("button", { name: "Edit Current Pay" }).click();
      await page.getByRole("button", { name: "Edit Pay Details" }).first().click();
      await page.getByRole("button", { name: "How this is calculated" }).click();
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("merge import review and its error state have no serious violations", async ({ page }) => {
      await page.goto("/settings/?demo=1");
      await expect(page.locator("main h1")).toBeVisible();
      const paste = page.getByLabel("Or Paste JSON");
      await paste.fill('{"schemaVersion":1,"kind":"c3-additions","opportunities":[{"company":"A"}]}');
      await page.getByRole("button", { name: "Review Import" }).click();
      await expect(page.locator("main").getByRole("alert")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await paste.fill(
        JSON.stringify({
          schemaVersion: 1,
          kind: "c3-additions",
          opportunities: [
            { company: "Northwind Example", roleTitle: "PM", stageId: "applied" },
            { company: "Quillfeather Health", roleTitle: "Senior Product Manager", stageId: "applied", notes: "x", events: [{ type: "note", date: "2026-12-04", summary: "Followed up" }] },
            // A possible duplicate of "Lead PM, Patient Experience", so the Possible Duplicates section is scanned too.
            { company: "Quillfeather Health", roleTitle: "Lead PM", stageId: "applied", events: [{ type: "note", date: "2026-12-05", summary: "Asked about timing" }] },
          ],
        }),
      );
      await page.getByRole("button", { name: "Review Import" }).click();
      await expect(page.getByRole("alertdialog")).toBeVisible();
      await expect(page.getByRole("alertdialog").getByRole("heading", { name: "Possible Duplicates" })).toBeVisible();
      await page.waitForTimeout(250);
      expect(await seriousViolations(page)).toEqual([]);
    });

    test("comp visible, sheet, command bar and dialogs have no serious violations", async ({ page }) => {
      await page.goto("/pipeline/?demo=1");
      await expect(page.locator("main h1")).toBeVisible();
      await page.getByRole("switch", { name: "Hide Comp" }).click();
      await page.getByRole("button", { name: /Prospecting/ }).click();
      expect(await seriousViolations(page)).toEqual([]);
      await page.locator("h3 button", { hasText: "Vantafield" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.waitForTimeout(250);
      expect(await seriousViolations(page)).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toBeHidden();
      await page.keyboard.press("n");
      await expect(page.getByRole("dialog")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
      await page.keyboard.press("Enter");
      await expect(page.getByLabel("Company (required)")).toBeVisible();
      await page.getByRole("button", { name: "Add opportunity" }).click();
      await expect(page.getByText("Enter the company name.")).toBeVisible();
      expect(await seriousViolations(page)).toEqual([]);
    });
  });
}

test("form errors are tied to their fields", async ({ page }) => {
  await page.goto("/?demo=1");
  await page.getByRole("button", { name: "New Opportunity" }).click();
  await page.getByRole("button", { name: "Add opportunity" }).click();
  const company = page.getByLabel("Company (required)");
  await expect(company).toHaveAttribute("aria-invalid", "true");
  await expect(company).toHaveAccessibleDescription("Enter the company name.");
  await expect(company).toBeFocused();
});

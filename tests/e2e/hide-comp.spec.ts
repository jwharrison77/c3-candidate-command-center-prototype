import { expect, test, type Page } from "@playwright/test";
import { buildSeed } from "../../src/lib/seed";

/** Every way a seeded comp value could appear in the DOM. */
function compNeedles(): string[] {
  const needles = new Set<string>();
  for (const o of buildSeed().opportunities) {
    const c = o.comp;
    if (!c) continue;
    for (const n of [c.baseMin, c.baseMax]) {
      if (n === undefined) continue;
      needles.add(`$${n.toLocaleString("en-US")}`);
      if (n >= 1000) {
        needles.add(n.toLocaleString("en-US"));
        needles.add(String(n));
      }
    }
    for (const s of [c.bonus, c.equity, c.benefitsNotes, c.postedRange, c.pto]) if (s) needles.add(s);
  }
  return [...needles];
}

async function expectNoComp(page: Page, where: string) {
  const html = await page.content();
  const found = compNeedles().filter((n) => html.includes(n));
  expect(found, `comp values leaked on ${where}`).toEqual([]);
}

test("Hide comp removes every comp value from the DOM", async ({ page }) => {
  const seed = buildSeed();
  await page.goto("/?demo=1");
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Hide Comp" })).toBeChecked(); // on by default in demo
  await expectNoComp(page, "Today");

  await page.getByRole("link", { name: "Pipeline" }).first().click();
  await expect(page.locator('section[data-stage-id="interviewing"]')).toBeVisible();
  await page.getByRole("button", { name: /Prospecting/ }).click();
  await expect(page.getByText("Hidden").first()).toBeVisible();
  await expect(page.getByText("Compensation hidden").first()).toBeAttached();
  await expectNoComp(page, "Pipeline / Active");
  for (const tab of ["Placed", "Closed"]) {
    await page.getByRole("tab", { name: new RegExp(tab) }).click();
    await expectNoComp(page, `Pipeline / ${tab}`);
  }
  for (const path of ["/interviews/", "/pay/", "/resumes/", "/settings/"]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    await expectNoComp(page, path);
  }
  for (const o of seed.opportunities.filter((x) => x.comp)) {
    await page.goto(`/opportunity/?id=${o.id}`);
    await expect(page.getByRole("heading", { level: 1, name: new RegExp(o.company) })).toBeVisible();
    await expect(page.locator("main").getByText("Compensation hidden").first()).toBeAttached();
    await expectNoComp(page, `detail ${o.company}`);
  }
});

test("Shift+H toggles comp visibility", async ({ page }) => {
  await page.goto("/pipeline/?demo=1");
  const driftglass = page.locator("article", { hasText: "Driftglass" });
  await expect(driftglass).toContainText("Hidden");
  await page.locator("main h1").click(); // focus out of any field
  await page.keyboard.press("Shift+H");
  await expect(driftglass).toContainText("$212,000 to $238,000/yr");
  await expect(page.getByRole("switch", { name: "Hide Comp" })).not.toBeChecked();
  await page.keyboard.press("Shift+H");
  await expect(driftglass).not.toContainText("$212,000");
  await expect(driftglass).toContainText("Hidden");
});

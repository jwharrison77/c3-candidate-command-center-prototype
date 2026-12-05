import { expect, test } from "@playwright/test";
import { liveRegion, readStoredDoc, seedDoc, seedLocal } from "./helpers";

test("an empty workspace asks for current pay and explains the empty list", async ({ page }) => {
  await page.goto("/pay/");
  await expect(page.getByRole("heading", { level: 1, name: "Compare pay" })).toBeVisible();
  await expect(page.getByText("No opportunities with pay yet")).toBeVisible();

  await page.getByRole("button", { name: "Save Current Pay" }).click();
  await expect(page.getByText("Enter your pay, or Cancel if you'd rather not.")).toBeVisible();

  // Inputs in a row line up even when one field has a hint under it.
  const pay = page.getByLabel("Pay (required)");
  const where = page.getByLabel("Where", { exact: true });
  expect((await pay.boundingBox())!.y).toBe((await where.boundingBox())!.y);

  // Money is tidied into accounting format when you leave the field.
  await pay.fill("100000");
  await pay.blur();
  await expect(pay).toHaveValue("$100,000.00");
  await page.getByLabel("Hours per Week").fill("abc");
  await page.getByRole("button", { name: "Save Current Pay" }).click();
  await expect(page.getByText(/Enter a number from 1 to 100/)).toBeVisible();

  await page.getByLabel("Hours per Week").fill("40");
  await page.getByLabel("Workdays per Week").fill("4");
  await page.getByLabel("Overtime Rule").selectOption("daily-8");
  await page.getByLabel("Where You Live").fill("Canton, GA");
  await page.getByRole("button", { name: "Save Current Pay" }).click();
  await expect(liveRegion(page)).toHaveText("Current pay saved");
  const card = page.locator("#current-pay");
  await expect(card).toContainText("$100,000/yr");
  await expect(card).toContainText("Assumed because it wasn't given");
  const stored = JSON.parse((await readStoredDoc(page))!);
  expect(stored.workspace.settings.pay).toMatchObject({ current: { rateType: "salary", amount: 100000, hoursPerWeek: 40, daysPerWeek: 4, overtimeRule: "daily-8" }, homeLocation: "Canton, GA" });
});

test("opportunities compare against current pay, with scenarios and editable terms", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const doc = seedDoc();
  await seedLocal(page, doc);
  const vantafield = doc.opportunities.find((o) => o.company === "Vantafield Security")!;
  await page.goto(`/pay/#pay-${vantafield.id}`);

  const item = page.locator(`#pay-${vantafield.id}`);
  // Linked straight to this one, so its breakdown is already open.
  await expect(item.getByRole("button", { name: "Hide Breakdown" })).toBeVisible();
  await expect(item.getByRole("table", { name: "Pay breakdown for Vantafield Security" })).toContainText("Comparable yearly value");
  await expect(item).toContainText(/More \(\d+%\)|Less \(\d+%\)|About the Same as Now/);
  for (const s of ["W-2 with benefits", "W-2 without benefits", "1099 or C2C"]) await expect(item.getByText(new RegExp(`^${s}`)).first()).toBeVisible();
  await expect(item.getByText("(matches what you've entered)")).toBeVisible();
  await expect(item.getByRole("heading", { name: "Pay needed to match your current pay" })).toBeVisible();

  await item.getByRole("button", { name: "Ask AI About This Offer" }).click();
  await expect(liveRegion(page)).toHaveText("Prompt copied");
  const prompt = await page.evaluate(() => navigator.clipboard.readText());
  expect(prompt).toContain("### Vantafield Security: Principal Product Manager");

  // Change the terms: as 1099 the value drops and the stored comp keeps its other fields.
  await item.getByRole("button", { name: "Edit Pay Details" }).click();
  await item.getByLabel("Employment Type").selectOption("1099");
  await item.getByRole("button", { name: "Save Pay Details" }).click();
  await expect(liveRegion(page)).toHaveText("Pay details saved for Vantafield Security");
  const stored = JSON.parse((await readStoredDoc(page))!);
  const comp = stored.opportunities.find((o: { id: string }) => o.id === vantafield.id).comp;
  expect(comp).toMatchObject({ employmentType: "1099", baseMin: 188000, bonus: "12% target" });
  await expect(item).toContainText("Extra self-employment tax");

  // Opportunities without a pay amount are listed with a way to add one.
  await expect(page.locator("#needs-pay")).toContainText("Saltmeadow Bio");
});

test("the opportunity page links to Compare Pay and keeps pay details when comp is saved", async ({ page }) => {
  const doc = seedDoc();
  await seedLocal(page, doc);
  const marigold = doc.opportunities.find((o) => o.company === "Marigold Fintech")!;
  await page.goto(`/opportunity/?id=${marigold.id}`);
  const max = page.getByLabel("Base Maximum");
  await max.fill("180000");
  await max.blur();
  await expect(max).toHaveValue("$180,000.00");

  // The dropdown arrow is drawn 12px in from the right edge.
  const select = page.getByLabel("Rate Type");
  const box = (await select.boundingBox())!;
  const arrow = (await select.locator("xpath=following-sibling::*[1]").boundingBox())!;
  expect(Math.round(box.x + box.width - (arrow.x + arrow.width))).toBe(12);
  await page.getByRole("button", { name: "Save Compensation" }).click();
  await expect(liveRegion(page)).toHaveText("Compensation saved");
  const comp = JSON.parse((await readStoredDoc(page))!).opportunities.find((o: { id: string }) => o.id === marigold.id).comp;
  expect(comp).toMatchObject({ baseMax: 180000, employmentType: "w2", bonusTargetPercent: 10 });

  await page.getByRole("link", { name: "Compare Pay" }).click();
  await expect(page).toHaveURL(new RegExp(`/pay/#pay-${marigold.id}$`));
  await expect(page.locator(`#pay-${marigold.id}`).getByRole("button", { name: "Hide Breakdown" })).toBeVisible();
});

test.describe("phones", () => {
  test.use({ viewport: { width: 320, height: 800 } });

  test("tab bar has five items and Settings moves to the header", async ({ page }) => {
    await page.goto("/pay/?demo=1");
    const tabs = page.locator("nav[aria-label=Main]:visible").getByRole("link");
    await expect(tabs).toHaveText(["Today", "Pipeline", "Interviews", "Pay", "Resumes"]);
    await page.getByRole("link", { name: "Settings" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  });

  test("Compare Pay fits at 320px with every section open", async ({ page }) => {
    await seedLocal(page, seedDoc());
    await page.goto("/pay/");
    const show = page.getByRole("button", { name: "Show Breakdown" });
    await expect(show.first()).toBeVisible();
    while (await show.count()) await show.first().click();
    await page.getByRole("button", { name: "Edit Current Pay" }).click();
    await page.getByRole("button", { name: "How this is calculated" }).click();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

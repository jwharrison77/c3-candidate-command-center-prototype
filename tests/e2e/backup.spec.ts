import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { liveRegion, readStoredDoc, seedDoc, seedLocal } from "./helpers";

test("export then import round-trips identical data", async ({ page }, testInfo) => {
  await seedLocal(page, seedDoc());
  await page.goto("/settings/");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Export JSON" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^c3-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const file = testInfo.outputPath("backup.json");
  await download.saveAs(file);
  const exported = await readFile(file, "utf8");
  expect(JSON.parse(exported)).toEqual(JSON.parse((await readStoredDoc(page))!));

  // Change something, then restore the backup.
  await page.goto("/pipeline/");
  await page.getByRole("button", { name: "New Opportunity" }).click();
  await page.getByLabel("Company (required)").fill("Not in backup");
  await page.getByLabel("Role Title (required)").fill("PM");
  await page.getByRole("button", { name: "Add opportunity" }).click();
  expect(JSON.parse((await readStoredDoc(page))!).opportunities).toHaveLength(19);

  await page.goto("/settings/");
  await page.getByLabel("Backup File (.json)").setInputFiles(file);
  const confirm = page.getByRole("alertdialog", { name: "Replace your data with this backup?" });
  await expect(confirm).toContainText("Opportunities18");
  await expect(confirm).toContainText("Contacts6");
  await expect(confirm).toContainText("Resume versions3");
  await confirm.getByRole("button", { name: "Replace Data" }).click();
  await expect(liveRegion(page)).toHaveText("Imported 18 opportunities.");
  expect(JSON.parse((await readStoredDoc(page))!)).toEqual(JSON.parse(exported));

  // A second export is byte-identical to the first.
  const [again] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export JSON" }).click()]);
  const file2 = testInfo.outputPath("backup2.json");
  await again.saveAs(file2);
  expect(await readFile(file2, "utf8")).toBe(exported);
});

test("invalid files are rejected with a clear error and no data change", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/settings/");
  await expect(page.getByRole("heading", { name: "Backup" })).toBeVisible();
  const before = await readStoredDoc(page);
  const input = page.getByLabel("Backup File (.json)");

  await input.setInputFiles({ name: "broken.json", mimeType: "application/json", buffer: Buffer.from("{not json") });
  await expect(page.locator("main").getByRole("alert")).toHaveText(/isn't valid JSON.*hasn't changed/);
  await expect(input).toHaveAttribute("aria-invalid", "true");

  await input.setInputFiles({
    name: "wrong.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ schemaVersion: 1, workspace: {}, opportunities: "nope" })),
  });
  await expect(page.locator("main").getByRole("alert")).toHaveText(/doesn't match the C3 backup format/);
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  expect(await readStoredDoc(page)).toBe(before);
});

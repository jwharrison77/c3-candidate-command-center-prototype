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
  expect(JSON.parse((await readStoredDoc(page))!).opportunities).toHaveLength(20);

  await page.goto("/settings/");
  await page.getByRole("radio", { name: /Replace All Data/ }).check();
  await page.getByLabel("JSON File (.json)").setInputFiles(file);
  const confirm = page.getByRole("alertdialog", { name: "Replace your data with this backup?" });
  await expect(confirm).toContainText("Opportunities19");
  await expect(confirm).toContainText("Contacts6");
  await expect(confirm).toContainText("Resume versions3");
  await expect(confirm).toContainText("Onboarding tasks14");
  await confirm.getByRole("button", { name: "Replace Data" }).click();
  await expect(liveRegion(page)).toHaveText("Imported 19 opportunities.");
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
  const input = page.getByLabel("JSON File (.json)");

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

const additions = {
  schemaVersion: 1,
  kind: "c3-additions",
  contacts: [{ ref: "a", name: "Avery Example", company: "Northwind Example", type: "referrer" }],
  opportunities: [
    {
      company: "Northwind Example",
      roleTitle: "Product Manager",
      stageId: "applied",
      source: "Referral",
      contactRefs: ["a"],
      events: [{ type: "outreach", channel: "LinkedIn", date: "2026-12-04T12:44:00-05:00", summary: "Asked Avery for a referral" }],
    },
  ],
};

test("pasted AI JSON is added to existing data after review", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/settings/");
  await expect(page.getByRole("radio", { name: /Add to My Data/ })).toBeChecked();

  await page.getByLabel("Or Paste JSON").fill("```json\n" + JSON.stringify(additions) + "\n```");
  await page.getByRole("button", { name: "Review Import" }).click();
  const review = page.getByRole("alertdialog", { name: "Add these records to your data?" });
  await expect(review).toContainText("New opportunities1");
  await expect(review).toContainText("New contacts1");
  await expect(review).toContainText("Northwind Example: Product Manager");
  await review.getByRole("button", { name: "Add to My Data" }).click();
  await expect(liveRegion(page)).toHaveText("Added 1 opportunity");
  await expect(page.getByLabel("Or Paste JSON")).toHaveValue("");

  const stored = JSON.parse((await readStoredDoc(page))!);
  expect(stored.opportunities).toHaveLength(20);
  expect(stored.contacts).toHaveLength(7);

  // Importing the same thing again finds nothing new.
  await page.getByLabel("Or Paste JSON").fill(JSON.stringify(additions));
  await page.getByRole("button", { name: "Review Import" }).click();
  await expect(page.getByText("Nothing new to add. Everything in this import is already in C3.")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("an additions file can't replace all data", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/settings/");
  const before = await readStoredDoc(page);
  await page.getByRole("radio", { name: /Replace All Data/ }).check();
  await page.getByLabel("Or Paste JSON").fill(JSON.stringify(additions));
  await page.getByRole("button", { name: "Review Import" }).click();
  await expect(page.locator("main").getByRole("alert")).toHaveText(/can only be added.*hasn't changed/);
  await expect(page.getByLabel("Or Paste JSON")).toHaveAttribute("aria-invalid", "true");
  expect(await readStoredDoc(page)).toBe(before);
});

test("Copy AI Prompt copies a prompt with the person's stages and opportunities", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const doc = seedDoc();
  await seedLocal(page, doc);
  await page.goto("/settings/");
  await page.getByRole("button", { name: "Copy AI Prompt" }).click();
  await expect(liveRegion(page)).toHaveText("Prompt copied");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("- interviewing: Interviewing (active)");
  expect(copied).toContain(`company: "${doc.opportunities[0].company}"`);
});

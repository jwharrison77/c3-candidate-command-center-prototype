import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { readStoredDoc, seedLocal } from "./helpers";

const CORRUPT = '{"schemaVersion":1,"workspace":null,"opportunities":[{"company":"Real data I care about"}]}';

test("corrupted stored data shows recovery and is never overwritten", async ({ page }, testInfo) => {
  await seedLocal(page, CORRUPT);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your saved data couldn't be read" })).toBeVisible();
  expect(await readStoredDoc(page)).toBe(CORRUPT);

  // Shortcuts that would write are inert; navigation keeps the data intact.
  await page.keyboard.press("Shift+H");
  await page.getByRole("link", { name: "Pipeline" }).first().click();
  await expect(page.getByRole("heading", { name: "Your saved data couldn't be read" })).toBeVisible();
  await page.reload();
  expect(await readStoredDoc(page)).toBe(CORRUPT);

  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download raw data (JSON)" }).click(),
  ]);
  const file = testInfo.outputPath("raw.json");
  await download.saveAs(file);
  expect(await readFile(file, "utf8")).toBe(CORRUPT);
});

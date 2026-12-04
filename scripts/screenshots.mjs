// Captures Today, Pipeline and Opportunity detail (demo data) in light and dark
// themes into docs/screenshots/. Needs the static server: node scripts/serve-out.mjs 4321
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:4321";
mkdirSync("docs/screenshots", { recursive: true });
const browser = await chromium.launch();
for (const scheme of ["light", "dark"]) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: scheme, timezoneId: "America/New_York" });
  await page.goto(`${base}/?demo=1`);
  await page.getByRole("heading", { name: "Your move" }).waitFor();
  await page.waitForTimeout(400); // let switch transitions settle
  await page.screenshot({ path: `docs/screenshots/today-${scheme}.png` });
  await page.getByRole("link", { name: "Pipeline" }).first().click();
  await page.locator('section[data-stage-id="interviewing"]').waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `docs/screenshots/pipeline-${scheme}.png` });
  await page.locator("h3 button", { hasText: "Quillfeather" }).click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(250);
  await page.screenshot({ path: `docs/screenshots/opportunity-${scheme}.png` });
  await page.close();
}
await browser.close();
console.log("Saved to docs/screenshots/");

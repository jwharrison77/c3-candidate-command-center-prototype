// Captures Today, Pipeline and Opportunity detail (demo data) in light and dark
// themes, plus the v2 onboarding, offer, debrief and Reports views and the Next Move and Possible Duplicates views, into docs/screenshots/. Needs the static server: node scripts/serve-out.mjs 4321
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

// Ask C3 v2: onboarding, pre-check, offer panels, benefits, debrief and Reports (light theme).
{
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: "light", timezoneId: "America/New_York" });
  const shot = (name, target = page) => target.screenshot({ path: `docs/screenshots/${name}.png` });
  const open = async (company) => {
    await page.goto(`${base}/pipeline/?demo=1`);
    await page.locator("h3 button", { hasText: company }).click();
    await page.getByRole("link", { name: "Open Full Page" }).click();
    await page.getByRole("heading", { level: 1, name: new RegExp(company) }).waitFor();
  };
  // Northwind is on the Placed tab, so open it from Today's onboarding list.
  await page.goto(`${base}/?demo=1`);
  await page.locator("#onboarding-due a").first().click();
  await page.getByRole("progressbar").waitFor();
  await page.waitForTimeout(600);
  await shot("v2-onboarding");

  await open("Vantafield Security");
  await page.locator("#main").focus();
  await page.keyboard.press("Shift+H");
  await page.getByRole("button", { name: "What Changed?" }).click();
  await page.locator("[data-change-summary] p").first().waitFor();
  await page.waitForTimeout(300);
  await page.locator("[data-what-changed]").scrollIntoViewIfNeeded();
  await shot("v2-offer-what-changed", page.locator("[data-what-changed]"));
  await shot("v2-pay-fairness", page.locator("[data-fairness]"));
  await page.getByRole("button", { name: "Explain My Benefits" }).click();
  const benefits = page.getByRole("dialog", { name: /Explain my benefits/ });
  await benefits.getByRole("button", { name: "Use Sample Text" }).click();
  await benefits.getByRole("button", { name: "Explain Benefits" }).click();
  await benefits.locator("[data-benefits-result]").waitFor();
  await page.waitForTimeout(300);
  await shot("v2-benefits", benefits.locator("[data-benefits-result]"));
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.getByRole("button", { name: /^Move To another stage/ }).first().click();
  await page.getByRole("menuitem", { name: "Offer Accepted" }).click();
  await page.locator("[data-precheck]").waitFor();
  await page.waitForTimeout(400);
  await shot("v2-precheck");
  await page.keyboard.press("Escape");

  await open("Halcyon Grove Media");
  await page.getByRole("button", { name: /^Add Debrief/ }).first().click();
  const form = page.locator("[data-debrief-form]");
  await form.getByLabel(/Your Notes/).fill("Good rapport with Marcus. The roadmap answer ran long; tighten it.");
  await form.getByRole("radio", { name: /4/ }).check();
  await form.getByRole("button", { name: "Save and Summarize" }).click();
  await form.locator("[data-debrief-result]").waitFor();
  await page.mouse.move(0, 0);
  // Let the "Debrief saved" toast clear so it doesn't cover the approval card.
  await page.locator("#app-live-region:empty").waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(300);
  await shot("v2-debrief", form);

  await page.goto(`${base}/reports/?demo=1`);
  await page.getByRole("heading", { level: 1, name: "Reports" }).waitFor();
  await page.waitForTimeout(800);
  await page.screenshot({ path: "docs/screenshots/v2-reports.png", fullPage: true });
  await page.close();
}

// Next Move on a Rejected card, and Possible Duplicates in the Add to My Data preview (both themes).
for (const scheme of ["light", "dark"]) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: scheme, timezoneId: "America/New_York" });
  await page.goto(`${base}/pipeline/?demo=1`);
  await page.getByRole("tab", { name: /Closed/ }).click();
  const rejected = page.locator('section[data-stage-id="rejected"]');
  await rejected.locator("article").first().waitFor();
  await page.waitForTimeout(300);
  await rejected.screenshot({ path: `docs/screenshots/next-move-rejected-${scheme}.png` });

  await page.goto(`${base}/settings/?demo=1`);
  await page.getByLabel("Or Paste JSON").fill(
    JSON.stringify({
      schemaVersion: 1,
      kind: "c3-additions",
      opportunities: [
        {
          company: "Quillfeather Health",
          roleTitle: "Lead PM",
          stageId: "interviewing",
          events: [{ type: "email", channel: "Email", date: "2026-12-09T10:00:00-05:00", summary: "Recruiter sent next steps" }],
        },
      ],
    }),
  );
  await page.getByRole("button", { name: "Review Import" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("heading", { name: "Possible Duplicates" }).waitFor();
  await page.waitForTimeout(500);
  await dialog.screenshot({ path: `docs/screenshots/import-possible-duplicates-${scheme}.png` });
  await page.close();
}
await browser.close();
console.log("Saved to docs/screenshots/");

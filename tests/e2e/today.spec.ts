import { expect, test } from "@playwright/test";
import { addDays, setHours, setMinutes } from "date-fns";
import { seedLocal } from "./helpers";
import { createEmptyDocument } from "../../src/lib/store/repository";
import { localInputToIsoWithOffset, toDateInputValue, toDateTimeInputValue } from "../../src/lib/derive";
import type { C3Document, Opportunity } from "../../src/lib/schema";

test("empty states render with no data", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Nothing on deck. Good day to follow up on quiet leads.")).toBeVisible();
  await expect(page.getByRole("link", { name: "See who's going quiet" })).toHaveAttribute("href", "#going-quiet");
  await expect(page.getByText("Nothing is waiting on you. Nice.")).toBeVisible();
  await expect(page.getByText(/Nobody has gone quiet/)).toBeVisible();
  await expect(page.getByText(/No activity logged this week/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Add your first opportunity" })).toBeVisible();
});

function doc(): C3Document {
  const now = new Date();
  const d = createEmptyDocument();
  const old = addDays(now, -30).toISOString();
  const mk = (id: string, company: string, ball: "me" | "them", extra: Partial<Opportunity> = {}): Opportunity => ({
    id, company, roleTitle: "PM", stageId: "applied", source: "LinkedIn", ballInCourt: ball, onHold: false,
    contactIds: [], interviewRounds: [], createdAt: old, updatedAt: old, ...extra,
  });
  d.opportunities = [
    mk("00000000-0000-4000-8000-0000000000a1", "Overdueco", "me", { nextActionDue: toDateInputValue(addDays(now, -1)), nextAction: "Reply to recruiter" }),
    mk("00000000-0000-4000-8000-0000000000a2", "Laterco", "me", { nextActionDue: toDateInputValue(addDays(now, 3)) }),
    mk("00000000-0000-4000-8000-0000000000a3", "Sixdayco", "them"),
    mk("00000000-0000-4000-8000-0000000000a4", "Freshco", "them"),
  ];
  const ev = (n: string, opp: string, daysAgo: number) => ({
    id: `00000000-0000-4000-8000-0000000000${n}`, opportunityId: opp, type: "applied" as const, channel: "ATS",
    date: addDays(now, -daysAgo).toISOString(), summary: "Applied", createdAt: old, updatedAt: old,
  });
  d.events = [ev("b1", d.opportunities[2].id, 6), ev("b2", d.opportunities[3].id, 2)];
  d.interviews = [{
    id: "00000000-0000-4000-8000-0000000000c1", opportunityId: d.opportunities[3].id,
    start: localInputToIsoWithOffset(toDateTimeInputValue(setMinutes(setHours(addDays(now, 1), 10), 0))),
    durationMinutes: 30, format: "Zoom", interviewers: ["Pat"], createdAt: old, updatedAt: old,
  }];
  return d;
}

test("Your move, Going quiet (respecting staleAfterDays) and this week's interviews", async ({ page }) => {
  await seedLocal(page, doc());
  await page.goto("/");
  const yourMove = page.locator("#your-move");
  await expect(yourMove.locator("li").first()).toContainText("Overdueco");
  await expect(yourMove.locator("li").first()).toContainText("Overdue");
  await expect(yourMove.locator("li").nth(1)).toContainText("Laterco");

  const quiet = page.locator("#going-quiet");
  await expect(quiet).toContainText("Sixdayco");
  await expect(quiet).toContainText("6 days quiet");
  await expect(quiet).not.toContainText("Freshco");

  const week = page.locator("#interviews-week");
  await expect(week).toContainText("Freshco");
  await expect(week).toContainText(/Tomorrow/);
  await expect(week).toContainText(/10:00 AM E[SD]T/);

  // Raise the threshold to 7 days: Sixdayco is no longer going quiet.
  await page.goto("/settings/");
  await page.getByLabel("Going quiet after (days)").fill("7");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("/");
  await expect(page.locator("#going-quiet")).not.toContainText("Sixdayco");
  await expect(page.getByText(/Nobody has gone quiet/)).toBeVisible();
});

test("metric tiles and Signals summarise the pipeline", async ({ page }) => {
  await seedLocal(page, doc());
  await page.goto("/");
  const metrics = page.getByRole("region", { name: "Pipeline at a glance" });
  await expect(metrics.getByRole("definition").filter({ hasText: /^4$/ })).toHaveCount(1); // active
  await expect(metrics).toContainText("1 overdue");
  await expect(metrics).toContainText("Next: Freshco");

  const signals = page.getByRole("region", { name: "Here’s what deserves your attention." });
  const items = signals.getByRole("listitem");
  await expect(items).toHaveCount(3);
  await expect(items.first()).toContainText("Risk");
  await expect(items.first()).toContainText("A next step is overdue");
  await expect(items.first()).toContainText("Overdueco: Reply to recruiter.");
  await expect(signals).toContainText("Interview in");
  await expect(signals).toContainText("No AI, and nothing leaves this browser.");
  await signals.getByRole("link", { name: "Review your move" }).click();
  await expect(page).toHaveURL(/#your-move$/);
});

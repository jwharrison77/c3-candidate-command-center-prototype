import { expect, test, type Page } from "@playwright/test";
import { expectVisibleFocus, liveRegion, readStoredDoc, seedDoc, seedLocal, tabUntilFocused } from "./helpers";
import type { C3Document } from "../../src/lib/schema";

const EXISTING = "Senior Product Manager, HR Tech (contract via Optomi)";

function doc() {
  return seedDoc((d) => {
    const base = d.opportunities.find((o) => o.company === "Pebblewise Education")!;
    d.opportunities.push({ ...base, id: "00000000-0000-4000-8000-0000000000ad", company: "ADP", roleTitle: EXISTING, contactIds: [], interviewRounds: [] });
  });
}

const additions = (roleTitle: string) => ({
  schemaVersion: 1,
  kind: "c3-additions",
  opportunities: [
    {
      company: "ADP",
      roleTitle,
      stageId: "applied",
      events: [{ type: "email", channel: "Email", date: "2026-12-09T10:00:00-05:00", summary: "Recruiter sent next steps" }],
    },
  ],
});

async function review(page: Page, roleTitle: string) {
  await seedLocal(page, doc());
  await page.goto("/settings/");
  await page.getByLabel("Or Paste JSON").fill(JSON.stringify(additions(roleTitle)));
  await page.getByRole("button", { name: "Review Import" }).click();
  return page.getByRole("alertdialog", { name: "Add these records to your data?" });
}

const adpCards = async (page: Page) => {
  const d = JSON.parse((await readStoredDoc(page))!) as C3Document;
  return d.opportunities.filter((o) => o.company === "ADP");
};

test("a possible duplicate defaults to Add to Existing and adds the events there", async ({ page }) => {
  const dialog = await review(page, "Senior Product Manager");
  await expect(dialog.getByRole("heading", { name: "Possible Duplicates" })).toBeVisible();
  const group = dialog.getByRole("group", { name: "ADP: Senior Product Manager" });
  await expect(group).toHaveCount(1);
  await expect(group.getByRole("radio", { name: `Add to Existing: ADP: ${EXISTING}` })).toBeChecked();
  await expect(dialog).toContainText("New opportunities0");
  await expect(dialog).toContainText("Updated opportunities1");

  await dialog.getByRole("button", { name: "Add to My Data" }).click();
  await expect(liveRegion(page)).toHaveText("Updated 1");
  const cards = await adpCards(page);
  expect(cards).toHaveLength(1);
  const d = JSON.parse((await readStoredDoc(page))!) as C3Document;
  expect(d.events.filter((e) => e.opportunityId === cards[0].id).map((e) => e.summary)).toEqual(["Recruiter sent next steps"]);
});

test("choosing Create New Card by keyboard updates the counts live and creates a card", async ({ page }) => {
  const dialog = await review(page, "Senior Product Manager");
  const group = dialog.getByRole("group", { name: "ADP: Senior Product Manager" });
  const existing = group.getByRole("radio", { name: /Add to Existing/ });
  await tabUntilFocused(page, existing);
  await expectVisibleFocus(page);
  await page.keyboard.press("ArrowDown");
  await expect(group.getByRole("radio", { name: "Create New Card" })).toBeChecked();
  await expect(group.getByRole("radio", { name: "Create New Card" })).toBeFocused();
  await expect(liveRegion(page)).toHaveText("1 new, 0 updated");
  await expect(dialog).toContainText("New opportunities1");
  await expect(dialog).toContainText("Updated opportunities0");

  // The label row is the target: at least 44 px tall.
  const box = await group.locator("label").first().boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(44);

  await dialog.getByRole("button", { name: "Add to My Data" }).click();
  await expect(liveRegion(page)).toHaveText("Added 1 opportunity");
  expect(await adpCards(page)).toHaveLength(2);
});

test("an unrelated title at the same company is not a possible duplicate", async ({ page }) => {
  const dialog = await review(page, "Payroll Specialist");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Possible Duplicates" })).toHaveCount(0);
  await expect(dialog).toContainText("New opportunities1");
});

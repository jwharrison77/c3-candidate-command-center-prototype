import { expect, test, type Page } from "@playwright/test";
import { card, column, liveRegion, openFullPage, readStoredDoc, seedDoc, seedLocal } from "./helpers";
import type { C3Document } from "../../src/lib/schema";

/**
 * Next Move is set automatically on stage moves and announced. These tests
 * start from data saved by this version (the one-time load migration is
 * recorded), so the hand-set values below stay and the moves do the work.
 */
function doc() {
  return seedDoc((d) => {
    const set = (company: string, ball: "me" | "them") => {
      d.opportunities.find((o) => o.company.startsWith(company))!.ballInCourt = ball;
    };
    set("Kestrel", "them"); // Rejected
    set("Brightmoor", "me"); // Closed
  });
}

const stored = async (page: Page, company: string) => {
  const d = JSON.parse((await readStoredDoc(page))!) as C3Document;
  return d.opportunities.find((o) => o.company.startsWith(company))!;
};

const closedTab = (page: Page) => page.getByRole("tab", { name: /Closed/ }).click();

async function seedCurrent(page: Page, d: C3Document) {
  await page.addInitScript(() => localStorage.setItem("c3.migrations.v1", JSON.stringify(["next-move-none"])));
  await seedLocal(page, d);
}

test.describe("moves", () => {
  test.beforeEach(async ({ page }) => {
    await seedCurrent(page, doc());
    await page.goto("/pipeline/");
    await expect(column(page, "applied")).toBeVisible();
  });

  test("Move To menu: Rejected sets No Action Needed, and back to Active sets Your Move", async ({ page }) => {
    await card(page, "Pebblewise").getByRole("button", { name: /to another stage$/ }).click();
    await page.getByRole("menuitem", { name: "Rejected" }).click();
    await expect(liveRegion(page)).toHaveText("Pebblewise Education moved to Rejected. Next Move set to No Action Needed");
    expect((await stored(page, "Pebblewise")).ballInCourt).toBe("none");

    await closedTab(page);
    const moved = column(page, "rejected").locator("article", { hasText: "Pebblewise" });
    await expect(moved.getByText("No Action Needed")).toBeVisible();

    await moved.getByRole("button", { name: /to another stage$/ }).click();
    await page.getByRole("menuitem", { name: "Recruiter Screening" }).click();
    await expect(liveRegion(page)).toHaveText("Pebblewise Education moved to Recruiter Screening. Next Move set to Your Move");
    expect((await stored(page, "Pebblewise")).ballInCourt).toBe("me");
  });

  test("mouse drag into Closed sets No Action Needed and announces it", async ({ page }) => {
    await closedTab(page);
    const handle = card(page, "Kestrel").getByRole("button", { name: /Drag Kestrel/ });
    const target = column(page, "closed");
    await handle.scrollIntoViewIfNeeded();
    const from = await handle.boundingBox();
    const to = await target.boundingBox();
    if (!from || !to) throw new Error("no boxes");
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + 40, from.y + 10, { steps: 5 });
    await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 15 });
    await page.mouse.up();
    const dialog = page.getByRole("dialog", { name: /Close Kestrel/ });
    await dialog.getByLabel("Closed Reason (required)").selectOption("Role filled");
    await dialog.getByRole("button", { name: "Close Opportunity" }).click();
    await expect(liveRegion(page)).toHaveText("Kestrel Bay Foods moved to Closed. Next Move set to No Action Needed");
    expect((await stored(page, "Kestrel")).ballInCourt).toBe("none");
  });

  test("keyboard drag into Rejected sets No Action Needed and announces it", async ({ page }) => {
    await closedTab(page);
    const handle = card(page, "Brightmoor").getByRole("button", { name: /Drag Brightmoor/ });
    await handle.focus();
    await page.keyboard.press("Space");
    const dndLive = page.locator("[id^=DndLiveRegion]");
    await expect(dndLive).toContainText("Picked up");
    // dnd-kit attaches its arrow-key listener on the next tick after pickup.
    await page.waitForTimeout(50);
    await page.keyboard.press("ArrowLeft");
    await expect(dndLive).toContainText("is over Rejected");
    await page.keyboard.press("Space");
    await expect(liveRegion(page)).toHaveText("Brightmoor Studios moved to Rejected. Next Move set to No Action Needed");
    expect((await stored(page, "Brightmoor")).ballInCourt).toBe("none");
  });

  test("the Next Move select offers all three values and keeps a hand-set value", async ({ page }) => {
    await closedTab(page);
    await card(page, "Juniper").locator("h3 button").click();
    const main = await openFullPage(page);
    const select = main.getByLabel("Next Move", { exact: true });
    await expect(select).toHaveValue("none");
    await expect(select.locator("option")).toHaveText(["Your Move", "Waiting on Them", "No Action Needed"]);
    await select.selectOption("them");
    await expect(select).toHaveValue("them");
    const save = main.getByRole("button", { name: "Save Changes" });
    await expect(save).toBeEnabled();
    await save.click();
    await expect(liveRegion(page)).toHaveText("Saved changes to Juniper Ridge Energy");
    await page.reload();
    await expect(page.getByRole("main").getByLabel("Next Move", { exact: true })).toHaveValue("them");
  });
});

test("stored data from before No Action Needed shows closed cards as No Action Needed, once", async ({ page }) => {
  // No migration recorded yet: an older save where a Rejected card still says Waiting on Them.
  await seedLocal(page, doc());
  await page.goto("/pipeline/");
  await closedTab(page);
  await expect(card(page, "Kestrel").getByText("No Action Needed")).toBeVisible();
  // Set it back by hand; after the save the migration is recorded, so a reload keeps the choice.
  await card(page, "Kestrel").locator("h3 button").click();
  const main = await openFullPage(page);
  const select = main.getByLabel("Next Move", { exact: true });
  await select.selectOption("them");
  await expect(select).toHaveValue("them");
  const save = main.getByRole("button", { name: "Save Changes" });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(liveRegion(page)).toHaveText("Saved changes to Kestrel Bay Foods");
  await page.reload();
  await expect(page.getByRole("main").getByLabel("Next Move", { exact: true })).toHaveValue("them");
  expect((await stored(page, "Brightmoor")).ballInCourt).toBe("none");
});

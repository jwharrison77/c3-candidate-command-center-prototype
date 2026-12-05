import { expect, test, type Page } from "@playwright/test";
import { expectVisibleFocus, readStoredDoc, seedDoc, seedLocal } from "./helpers";
import { DEFAULT_ROUND_NAMES, type C3Document } from "../../src/lib/schema";

const QUILL = "Quillfeather Health";

async function openQuill(page: Page) {
  const d = seedDoc();
  await seedLocal(page, d);
  const id = d.opportunities.find((o) => o.company === QUILL)!.id;
  await page.goto(`/opportunity/?id=${id}`);
  return id;
}

async function storedRounds(page: Page, id: string) {
  const doc = JSON.parse((await readStoredDoc(page))!) as C3Document;
  return doc.opportunities.find((o) => o.id === id)!.interviewRounds.map((r) => r.name);
}

const [r1, r2, r3] = DEFAULT_ROUND_NAMES;

test("interview rounds reorder with the keyboard via the drag handle", async ({ page }) => {
  const id = await openQuill(page);
  const handle = page.getByRole("button", { name: `Reorder Round 1, ${r1}` });
  await handle.focus();
  await expectVisibleFocus(page);
  await page.keyboard.press("Space");
  await expect(page.getByText(new RegExp(`Picked up Round 1, ${r1}`))).toBeAttached();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByText(`Round 1, ${r1} is over position 2 of 3.`)).toBeAttached();
  await page.keyboard.press("Space");
  await expect.poll(() => storedRounds(page, id)).toEqual([r2, r1, r3]);
  await expect(page.getByRole("button", { name: `Reorder Round 2, ${r1}` })).toBeFocused();
});

test("interview rounds reorder with a mouse drag", async ({ page }) => {
  const id = await openQuill(page);
  const from = page.getByRole("button", { name: `Reorder Round 3, ${r3}` });
  const to = page.getByRole("button", { name: `Reorder Round 1, ${r1}` });
  await from.scrollIntoViewIfNeeded();
  await to.scrollIntoViewIfNeeded();
  const a = (await from.boundingBox())!;
  const b = (await to.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 - 10, { steps: 3 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 - 20, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => storedRounds(page, id)).toEqual([r3, r1, r2]);
});

test("row menu moves and removes rounds without dragging", async ({ page }) => {
  const id = await openQuill(page);
  await page.getByRole("button", { name: `More actions for Round 1, ${r1}` }).click();
  await expect(page.getByRole("menuitem", { name: "Move Up" })).toBeDisabled();
  await page.getByRole("menuitem", { name: "Move to Bottom" }).click();
  await expect.poll(() => storedRounds(page, id)).toEqual([r2, r3, r1]);
  await expect(page.locator("#app-live-region")).toContainText(`Moved ${r1} to position 3 of 3`);

  await page.getByRole("button", { name: `More actions for Round 1, ${r2}` }).click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await expect.poll(() => storedRounds(page, id)).toEqual([r3, r1]);
});

test("stages reorder within their group in Settings", async ({ page }) => {
  await seedLocal(page, seedDoc());
  await page.goto("/settings/");
  const handle = page.getByRole("button", { name: "Reorder Applied / Submitted" });
  await handle.focus();
  await page.keyboard.press("Space");
  // dnd-kit marks the handle as pressed once the keyboard drag has started.
  await expect(handle).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("ArrowUp");
  await expect(page.getByText("Applied / Submitted is over position 1 of 5.")).toBeAttached();
  await page.keyboard.press("Space");
  await expect(page.locator("#app-live-region")).toContainText("Moved Applied / Submitted to position 1 of 5 in Active");
  await expect.poll(async () => {
    const doc = JSON.parse((await readStoredDoc(page))!) as C3Document;
    return doc.workspace.stageConfig.stages.filter((s) => s.group === "active").map((s) => s.id).slice(0, 2);
  }).toEqual(["applied", "contacted"]);
});

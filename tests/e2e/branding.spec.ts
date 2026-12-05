import { expect, test } from "@playwright/test";

test("wordmark exposes C3 Candidate Command Center and title is set", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("C3 | Candidate Command Center");
  const mark = page.getByRole("link", { name: "C3 Candidate Command Center", exact: true }).first();
  await expect(mark).toBeVisible();
  await expect(mark).toHaveAccessibleName("C3 Candidate Command Center");
  // Every ³ glyph on the page is hidden from assistive tech.
  const exposed = await page.evaluate(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const bad: string[] = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (n.textContent?.includes("³") && !n.parentElement?.closest("script,style,[aria-hidden=true]")) bad.push(n.textContent);
    }
    return bad;
  });
  expect(exposed).toEqual([]);
  expect(await mark.ariaSnapshot()).not.toContain("³");
});

test("sub-pages keep the base title", async ({ page }) => {
  await page.goto("/pipeline/");
  await expect(page).toHaveTitle("Pipeline · C3 | Candidate Command Center");
});

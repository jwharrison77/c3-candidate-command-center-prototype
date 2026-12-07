import { expect, test } from "@playwright/test";
import { buildSeed } from "../../src/lib/seed";
import { liveRegion } from "./helpers";

const detailId = buildSeed().opportunities.find((o) => o.company === "Quillfeather Health")!.id;

test("Settings keeps your own profile links, ready to copy", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/settings/?demo=1");
  const card = page.locator("#profile-links");
  await expect(card).toContainText("No links saved yet");
  await card.getByLabel("LinkedIn").fill("linkedin.com/in/your-name");
  await card.getByLabel("Portfolio").fill("ftp://files.example.com");
  await card.getByRole("button", { name: "Save Links" }).click();
  await expect(card.getByLabel("Portfolio")).toBeFocused();
  await card.getByLabel("Portfolio").fill("your-name.example.com");
  await card.getByRole("button", { name: "Save Links" }).click();
  await expect(liveRegion(page)).toHaveText("Profile links saved");

  const saved = card.getByRole("list", { name: "Links" });
  await expect(saved.getByRole("link", { name: /^LinkedIn: linkedin\.com\/in\/your-name/ })).toHaveAttribute("href", "https://linkedin.com/in/your-name");
  await expect(saved.getByRole("link", { name: /^Portfolio/ })).toHaveAttribute("target", "_blank");
  await saved.getByRole("button", { name: "Copy Portfolio link" }).click();
  await expect(liveRegion(page)).toHaveText("Portfolio link copied");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("https://your-name.example.com/");
});

test("contacts show their LinkedIn, GitHub and other links, and the links can be edited", async ({ page }) => {
  await page.goto(`/opportunity/?id=${detailId}&demo=1`);
  await page.getByRole("button", { name: "New Contact" }).click();
  const form = page.getByRole("form", { name: "New Contact" });
  await form.getByLabel("Name (required)").fill("Robin Example");
  await form.getByLabel("LinkedIn").fill("linkedin.com/in/robin-example");
  await form.getByLabel("GitHub").fill("github.com/robin-example");
  await form.getByRole("button", { name: "Save Contact" }).click();

  const links = page.getByRole("list", { name: "Links for Robin Example" });
  await expect(links.getByRole("link", { name: /^LinkedIn/ })).toHaveAttribute("href", "https://linkedin.com/in/robin-example");
  await expect(links.getByRole("link", { name: /^GitHub/ })).toHaveAttribute("href", "https://github.com/robin-example");

  await page.getByRole("button", { name: "Edit Links for Robin Example" }).click();
  const dialog = page.getByRole("dialog", { name: "Links for Robin Example" });
  await dialog.getByLabel("GitHub").fill("");
  await dialog.getByLabel("Other Link").fill("social.example/@robin");
  await dialog.getByRole("button", { name: "Save Links" }).click();
  await expect(liveRegion(page)).toHaveText("Links saved for Robin Example");
  await expect(links.getByRole("link", { name: /^GitHub/ })).toHaveCount(0);
  await expect(links.getByRole("link", { name: /^Other Link/ })).toHaveAttribute("href", "https://social.example/@robin");
});

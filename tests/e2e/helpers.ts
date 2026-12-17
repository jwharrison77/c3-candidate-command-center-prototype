import { expect, type Page } from "@playwright/test";
import { buildSeed } from "../../src/lib/seed";
import type { C3Document } from "../../src/lib/schema";

export const DOC_KEY = "c3.document.v1";

/** Put a document in localStorage once per test (not again on reload). */
export async function seedLocal(page: Page, doc: C3Document | string) {
  const raw = typeof doc === "string" ? doc : JSON.stringify(doc);
  await page.addInitScript(
    ([key, value]) => {
      if (!sessionStorage.getItem("__seeded")) {
        localStorage.setItem(key, value);
        sessionStorage.setItem("__seeded", "1");
      }
    },
    [DOC_KEY, raw] as const,
  );
}

export function seedDoc(overrides?: (d: C3Document) => void): C3Document {
  const d = buildSeed(new Date());
  d.workspace.settings.hideComp = false;
  overrides?.(d);
  return d;
}

export async function readStoredDoc(page: Page): Promise<string | null> {
  return page.evaluate((key) => localStorage.getItem(key), DOC_KEY);
}

export const liveRegion = (page: Page) => page.locator("#app-live-region");

export const card = (page: Page, company: string) =>
  page.locator("article[data-opportunity-id]", { hasText: company });

export const column = (page: Page, stageId: string) => page.locator(`section[data-stage-id="${stageId}"]`);

/**
 * Click Open Full Page in the opportunity sheet and wait until the detail page
 * has replaced it. The link is a client-side navigation and the sheet has its
 * own details form, so until the sheet is gone a "Next Move" or "Location"
 * locator could match the sheet's field instead of the page's. Returns the
 * page's main landmark: scope form locators to it.
 */
export async function openFullPage(page: Page) {
  await page.getByRole("dialog").getByRole("link", { name: "Open Full Page" }).click();
  await expect(page).toHaveURL(/\/opportunity\//);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1 })).toBeVisible();
  return main;
}

/** Fails unless the focused element shows a visible focus indicator. */
export async function expectVisibleFocus(page: Page) {
  const info = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { ok: false, why: "nothing focused" };
    const cs = getComputedStyle(el);
    const outline = cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0;
    const ring = cs.boxShadow !== "none" && cs.boxShadow !== "";
    // cmdk/menus: focus lives on the input/menu with an active descendant highlighted by a ring.
    const wrapper = el.closest("[data-slot=input-group]");
    const wrapperRing = wrapper ? getComputedStyle(wrapper).boxShadow !== "none" : false;
    const isMenuItem = el.getAttribute("role") === "menuitem" && cs.backgroundColor !== "rgba(0, 0, 0, 0)";
    return {
      ok: el.matches(":focus-visible") && (outline || ring || wrapperRing || isMenuItem),
      why: `${el.tagName} ${el.getAttribute("aria-label") ?? el.textContent?.slice(0, 40)} outline=${cs.outlineStyle} ${cs.outlineWidth} shadow=${cs.boxShadow}`,
    };
  });
  expect(info.ok, `Focus not visible: ${info.why}`).toBe(true);
}

/** Press Tab until the focused element matches, keyboard only. */
export async function tabTo(page: Page, matcher: (name: string) => boolean, opts: { back?: boolean; max?: number } = {}) {
  for (let i = 0; i < (opts.max ?? 250); i++) {
    await page.keyboard.press(opts.back ? "Shift+Tab" : "Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || !["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA"].includes(el.tagName)) return "";
      return (el.getAttribute("aria-label") ?? el.innerText ?? el.textContent ?? "").replace(/\s+/g, " ").trim();
    });
    if (matcher(name)) return name;
  }
  throw new Error("tabTo: target never received focus");
}

/** Press Tab until `target` is focused (keyboard only). */
export async function tabUntilFocused(page: Page, target: import("@playwright/test").Locator, max = 60) {
  for (let i = 0; i < max; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("tabUntilFocused: target never received focus");
}

/**
 * Wait for a closed dialog to finish handing focus back. Radix restores focus
 * just after the dialog unmounts; a shortcut pressed in that gap can have its
 * focus taken away again. People can't type that fast, but tests can.
 */
export async function focusSettled(page: Page) {
  await page.evaluate(
    () => new Promise<void>((resolve) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())), 0)),
  );
}

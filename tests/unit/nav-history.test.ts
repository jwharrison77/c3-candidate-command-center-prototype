import { describe, expect, it } from "vitest";
import { backTarget, nextNavHistory, opportunityIdFrom, pageLabel } from "@/lib/nav-history";

const opp = "/opportunity/?id=abc";

describe("nav history", () => {
  it("moves current to previous on a new page, and ignores reloads", () => {
    const h1 = nextNavHistory({ current: null, previous: null }, "/pay/");
    expect(h1).toEqual({ current: "/pay/", previous: null });
    const h2 = nextNavHistory(h1, opp);
    expect(h2).toEqual({ current: opp, previous: "/pay/" });
    expect(nextNavHistory(h2, opp)).toBe(h2);
  });

  it("goes back to the page just left, before or after this page is recorded", () => {
    expect(backTarget({ current: "/pay/#pay-1", previous: "/" }, opp)).toBe("/pay/#pay-1");
    expect(backTarget({ current: opp, previous: "/pay/#pay-1" }, opp)).toBe("/pay/#pay-1");
    expect(backTarget({ current: `${opp}#comp-abc`, previous: "/" }, opp)).toBe("/");
    // Extra query values like demo=1 are still the same page.
    expect(backTarget({ current: `${opp}&demo=1`, previous: "/settings/?demo=1" }, opp)).toBe("/settings/?demo=1");
    expect(backTarget({ current: "/opportunity/?id=other", previous: "/" }, opp)).toBe("/opportunity/?id=other");
  });

  it("has no target for a fresh tab or when the only page is this one", () => {
    expect(backTarget({ current: null, previous: null }, opp)).toBeNull();
    expect(backTarget({ current: opp, previous: null }, opp)).toBeNull();
  });

  it("names pages and reads opportunity ids", () => {
    expect(pageLabel("/pay/#pay-1")).toBe("Pay");
    expect(pageLabel("/?demo=1")).toBe("Today");
    expect(pageLabel("/nowhere/")).toBeNull();
    expect(opportunityIdFrom("/opportunity/?id=xyz#comp-xyz")).toBe("xyz");
    expect(opportunityIdFrom("/pay/")).toBeNull();
  });
});

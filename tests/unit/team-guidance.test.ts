import { describe, expect, it } from "vitest";
import { attentionItems } from "@/lib/team/derive";
import { guidanceFor, NEEDS_SOON_DAYS, WHAT_YOU_NEED, whatYouNeed } from "@/lib/team/guidance";
import { tasksFromTemplate, toDateString } from "@/lib/team/onboarding";
import { buildTeamSeed } from "@/lib/team/seed";
import { WORK_STATES } from "@/lib/team/state-rules";

const NOW = new Date(2026, 11, 6, 12);
const TODAY = toDateString(NOW);

describe("onboarding gaps: what you'll need", () => {
  it("has guidance for every template task, with no dashes", () => {
    const keys = new Set(
      WORK_STATES.flatMap((st) => [...tasksFromTemplate("employee", TODAY, "e", st), ...tasksFromTemplate("contractor", TODAY, "c", st)]).map((t) => t.key),
    );
    for (const k of keys) expect(guidanceFor(k!), `missing guidance for ${k}`).toBeTruthy();
    expect(JSON.stringify(WHAT_YOU_NEED)).not.toMatch(/[–—]/);
  });

  it("flags onboarding tasks overdue or due within 2 days, not later ones or team items", () => {
    const items = attentionItems(buildTeamSeed(NOW), TODAY);
    const flagged = items.filter((i) => whatYouNeed(i));
    expect(flagged.length).toBeGreaterThan(0);
    expect(flagged.every((i) => i.source === "onboarding" && i.daysUntil <= NEEDS_SOON_DAYS)).toBe(true);
    expect(items.filter((i) => i.daysUntil > NEEDS_SOON_DAYS).every((i) => !whatYouNeed(i))).toBe(true);
    const i9 = flagged.find((i) => i.title === "Form I-9 Section 2 verified");
    expect(whatYouNeed(i9!)).toMatch(/List A/);
  });

  it("gives no note for team compliance items", () => {
    expect(whatYouNeed({ source: "team", key: "i9-2", daysUntil: -3 })).toBeUndefined();
    expect(whatYouNeed({ source: "onboarding", key: "i9-2", daysUntil: 3 })).toBeUndefined();
    expect(whatYouNeed({ source: "onboarding", key: "i9-2", daysUntil: 2 })).toBeTruthy();
  });
});

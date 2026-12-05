import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/seed";
import { parseDocumentJson, STAGE_IDS } from "@/lib/schema";
import { Repository } from "@/lib/store/repository";
import { createMemoryDocumentStore } from "@/lib/store/storage";
import { computeToday, compSummary, defaultBallForEvent, isStale, resumeStats } from "@/lib/derive";

const now = new Date("2026-12-04T12:00:00-05:00");

describe("seed", () => {
  it("validates and covers every stage group", () => {
    const seed = buildSeed(now);
    const parsed = parseDocumentJson(JSON.stringify(seed));
    expect(parsed.ok).toBe(true);
    expect(seed.opportunities).toHaveLength(18);
    expect(seed.contacts).toHaveLength(6);
    expect(seed.resumeVersions).toHaveLength(3);
    const upcoming = seed.interviews.filter((i) => Date.parse(i.start) > now.getTime());
    expect(upcoming).toHaveLength(5);
    const groups = new Set(
      seed.opportunities.map((o) => seed.workspace.stageConfig.stages.find((s) => s.id === o.stageId)!.group),
    );
    expect([...groups].sort()).toEqual(["active", "closed", "placed", "prospecting"]);
  });

  it("is deterministic for reset", () => {
    expect(buildSeed(now)).toEqual(buildSeed(now));
  });
});

describe("repository", () => {
  it("creates with default rounds and persists through the store", () => {
    const store = createMemoryDocumentStore();
    const repo = new Repository(store);
    const opp = repo.createOpportunity({ company: "Testco", roleTitle: "PM" });
    expect(opp.interviewRounds.map((r) => r.name)).toEqual(["Screening", "Hiring Manager", "Final"]);
    const reloaded = new Repository(store);
    const state = reloaded.getState();
    expect(state.status === "ready" && state.doc.opportunities[0].company).toBe("Testco");
  });

  it("requires a reason to close, not to reject", () => {
    const repo = new Repository(createMemoryDocumentStore());
    const opp = repo.createOpportunity({ company: "A", roleTitle: "B" });
    expect(() => repo.moveOpportunity(opp.id, STAGE_IDS.closed)).toThrow();
    expect(repo.moveOpportunity(opp.id, STAGE_IDS.rejected).to.id).toBe(STAGE_IDS.rejected);
    expect(repo.moveOpportunity(opp.id, STAGE_IDS.closed, "Ghosted").opportunity.closedReason).toBe("Ghosted");
  });

  it("does not overwrite corrupt data on load", () => {
    const store = createMemoryDocumentStore('{"schemaVersion":1,"oops":true}');
    const repo = new Repository(store);
    expect(repo.getState().status).toBe("corrupt");
    expect(store.readRaw()).toBe('{"schemaVersion":1,"oops":true}');
  });

  it("round-trips export and import exactly", () => {
    const repo = new Repository(createMemoryDocumentStore(JSON.stringify(buildSeed(now))));
    const json = repo.exportJson();
    const parsed = parseDocumentJson(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(JSON.stringify(parsed.doc, null, 2)).toBe(json);
  });

  it("sets ball in court when an event says so", () => {
    const repo = new Repository(createMemoryDocumentStore());
    const opp = repo.createOpportunity({ company: "A", roleTitle: "B", ballInCourt: "them" });
    repo.addEvent({ opportunityId: opp.id, type: "email", channel: "Email", date: now.toISOString(), summary: "x", setBallInCourt: "me" });
    const s = repo.getState();
    expect(s.status === "ready" && s.doc.opportunities[0].ballInCourt).toBe("me");
  });
});

describe("derived", () => {
  it("applies ball-in-court defaults", () => {
    expect(defaultBallForEvent("applied")).toBe("them");
    for (const t of ["outreach", "email", "screen", "interview", "feedback", "offer"] as const) {
      expect(defaultBallForEvent(t)).toBe("me");
    }
    expect(defaultBallForEvent("note")).toBeUndefined();
  });

  it("respects staleAfterDays", () => {
    const seed = buildSeed(now);
    const marigold = seed.opportunities.find((o) => o.company === "Marigold Fintech")!;
    expect(isStale(seed, marigold, now)).toBe(true); // 6 days quiet, threshold 5
    seed.workspace.settings.staleAfterDays = 7;
    expect(isStale(seed, marigold, now)).toBe(false);
  });

  it("computes Today sections", () => {
    const seed = buildSeed(now);
    const t = computeToday(seed, now);
    expect(t.yourMove[0].company).toBe("Tidewater Robotics"); // overdue first
    expect(t.goingQuiet.map((o) => o.company)).toContain("Driftglass Cloud");
    expect(t.goingQuiet.map((o) => o.company)).not.toContain("Fernhollow Retail"); // on hold
    expect(t.interviewsThisWeek.length).toBeGreaterThanOrEqual(5);
  });

  it("formats comp and resume stats", () => {
    expect(compSummary({ rateType: "salary", baseMin: 150000, baseMax: 180000 })).toBe("$150,000–$180,000/yr");
    const seed = buildSeed(now);
    const stats = resumeStats(seed, seed.resumeVersions[0].id);
    expect(stats.used).toBeGreaterThan(0);
    expect(stats.reached).toBeLessThanOrEqual(stats.used);
  });
});

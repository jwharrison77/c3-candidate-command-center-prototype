import { describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/seed";
import { parseDocumentJson, SCHEMA_VERSION, STAGE_IDS, type C3Document, type CompPackage } from "@/lib/schema";
import { Repository, createEmptyDocument } from "@/lib/store/repository";
import { createMemoryDocumentStore } from "@/lib/store/storage";
import { agreementProgress, checklistProgress, onboardingDueSoon, sortAgreements, taxNote, tasksFor } from "@/lib/onboarding/checklist";
import { SENSITIVE_MESSAGE, looksSensitive } from "@/lib/onboarding/sensitive";
import { stateFromLocation, stateTaxRule } from "@/lib/onboarding/states";
import { compDiff, latestChange, parseMoneyRange, payFairness } from "@/lib/offers";
import { precheck } from "@/lib/precheck";
import { BUILTIN_REPORTS, builtinReport } from "@/lib/reports/builtin";
import { computeReport } from "@/lib/ai/tools/report";

const now = new Date("2026-12-08T10:00:00-05:00");

function repoWith(doc: C3Document = createEmptyDocument(now.toISOString())) {
  return new Repository(createMemoryDocumentStore(JSON.stringify(doc)));
}
const docOf = (r: Repository) => {
  const s = r.getState();
  if (s.status !== "ready") throw new Error("not ready");
  return s.doc;
};

/** A test opportunity in Offer with a manager, a recruiter and comp. */
function offerFixture() {
  const repo = repoWith();
  const opp = repo.createOpportunity({ company: "Testco", roleTitle: "Product Manager", stageId: STAGE_IDS.offer, location: "Atlanta, GA" });
  repo.createContact({ name: "Mo Manager", type: "hiring_manager" }, opp.id);
  repo.createContact({ name: "Rae Recruiter", type: "recruiter" }, opp.id);
  repo.setComp(opp.id, { rateType: "salary", baseMin: 144000, baseMax: 144000, bonus: "10%", pto: "20 days", postedRange: "$150k to $190k" });
  return { repo, opp };
}

describe("schema version 2", () => {
  it("loads a version 1 backup with no data loss", () => {
    const v2 = buildSeed(now);
    const { onboardingTasks: _drop, ...rest } = v2;
    void _drop;
    const v1 = { ...rest, schemaVersion: 1 };
    const parsed = parseDocumentJson(JSON.stringify(v1));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.doc.schemaVersion).toBe(SCHEMA_VERSION);
    expect(parsed.doc.onboardingTasks).toEqual([]);
    // Everything that was there is still there, unchanged.
    const { schemaVersion: _a, onboardingTasks: _b, ...after } = parsed.doc;
    void _a;
    void _b;
    const { schemaVersion: _c, ...before } = v1;
    void _c;
    expect(after).toEqual(before);
  });

  it("saves as version 2 after a migrated load", () => {
    const { onboardingTasks: _drop, ...rest } = buildSeed(now);
    void _drop;
    const store = createMemoryDocumentStore(JSON.stringify({ ...rest, schemaVersion: 1 }));
    const repo = new Repository(store);
    expect(store.readRaw()).toContain('"schemaVersion":1');
    repo.updateSettings({ staleAfterDays: 6 });
    expect(JSON.parse(store.readRaw()!).schemaVersion).toBe(2);
  });

  it("rejects onboarding tasks for missing opportunities", () => {
    const doc = createEmptyDocument(now.toISOString());
    const bad = {
      ...doc,
      onboardingTasks: [
        {
          id: crypto.randomUUID(),
          createdAt: doc.workspace.createdAt,
          updatedAt: doc.workspace.createdAt,
          opportunityId: crypto.randomUUID(),
          category: "Tax",
          title: "x",
          owner: "me",
          status: "Done",
        },
      ],
    };
    expect(parseDocumentJson(JSON.stringify(bad)).ok).toBe(false);
  });
});

describe("onboarding checklist", () => {
  it("generates the GA checklist with dates from a Monday start", () => {
    const { repo, opp } = offerFixture();
    const { tasks, carriedOver, opportunity } = repo.acceptOffer(opp.id, { startDate: "2027-01-11", workState: "GA" }, now);
    const by = (k: string) => tasks.find((t) => t.key === k)!;
    expect(opportunity.stageId).toBe(STAGE_IDS.offerAccepted);
    expect(by("state-withholding").title).toBe("Georgia Form G-4");
    expect(by("i9-1").dueDate).toBe("2027-01-11");
    expect(by("i9-2").dueDate).toBe("2027-01-14");
    expect(by("i9-2").guidance).toMatch(/Bring acceptable identity and work authorization documents/);
    expect(by("benefits").dueDate).toBe("2027-02-10");
    expect(carriedOver).toEqual(["start date", "work state", "title", "manager", "contacts", "comp"]);
    expect(tasks.every((t) => t.guidance)).toBe(true);
    expect(taxNote("GA").text).toBe("Georgia uses Form G-4.");
  });

  it("gives TX no state form and an unlisted state the generic task", () => {
    const tx = offerFixture();
    const t = tx.repo.acceptOffer(tx.opp.id, { startDate: "2027-01-11", workState: "TX" }, now).tasks;
    expect(t.some((x) => x.category === "Tax" && x.key !== "w4")).toBe(false);
    expect(t).toHaveLength(13);
    expect(taxNote("TX").text).toMatch(/no state income tax/);

    const oh = offerFixture();
    const o = oh.repo.acceptOffer(oh.opp.id, { startDate: "2027-01-11", workState: "OH" }, now).tasks;
    expect(o.find((x) => x.key === "state-withholding")?.title).toBe("State withholding form");
    expect(taxNote("OH").text).toMatch(/Confirm the state withholding form with your employer/);
    expect(stateTaxRule("OH").listed).toBe(false);
  });

  it("doesn't duplicate tasks when an offer is accepted again", () => {
    const { repo, opp } = offerFixture();
    repo.acceptOffer(opp.id, { startDate: "2027-01-11", workState: "GA" }, now);
    repo.moveOpportunity(opp.id, STAGE_IDS.offer);
    const again = repo.acceptOffer(opp.id, { startDate: "2027-01-11", workState: "GA" }, now);
    expect(again.tasks).toHaveLength(0);
    expect(tasksFor(docOf(repo), opp.id)).toHaveLength(14);
  });

  it("reads the work state from the location", () => {
    expect(stateFromLocation("Atlanta, GA")).toBe("GA");
    expect(stateFromLocation("Austin, Texas (Hybrid)")).toBe("TX");
    expect(stateFromLocation("Charleston, West Virginia")).toBe("WV");
    expect(stateFromLocation("Remote")).toBeUndefined();
  });

  it("tracks progress, signatures and what's due soon", () => {
    const { repo, opp } = offerFixture();
    repo.acceptOffer(opp.id, { startDate: "2026-12-17", workState: "TX" }, now);
    const tasks = tasksFor(docOf(repo), opp.id);
    const agreements = tasks.filter((t) => t.category === "Agreements");
    expect(agreementProgress(tasks).label).toBe("0 of 4 signed");
    repo.markSigned(agreements[1].id, "2026-12-08");
    repo.markSigned(agreements[2].id, "2026-12-08");
    repo.markSigned(agreements[3].id, "2026-12-08");
    const after = tasksFor(docOf(repo), opp.id);
    expect(agreementProgress(after).label).toBe("3 of 4 signed");
    expect(after.find((t) => t.id === agreements[1].id)).toMatchObject({ signedDate: "2026-12-08", status: "Done" });
    expect(sortAgreements(after.filter((t) => t.category === "Agreements"))[0].id).toBe(agreements[0].id);

    const p = checklistProgress(docOf(repo), docOf(repo).opportunities[0], now);
    expect(p.valueText).toBe("3 of 13 tasks complete");
    expect(p.label).toBe("3 of 13 done, starts in 9 days");

    const soon = onboardingDueSoon(docOf(repo), now);
    expect(soon.length).toBeGreaterThan(0);
    expect(soon.every((d) => d.daysUntil <= 2 && d.task.status !== "Done")).toBe(true);
  });
});

describe("sensitive values", () => {
  it("rejects notes with an SSN or bank number, and saves nothing", () => {
    const { repo, opp } = offerFixture();
    const { tasks } = repo.acceptOffer(opp.id, { startDate: "2027-01-11", workState: "GA" }, now);
    const before = JSON.stringify(docOf(repo));
    for (const notes of ["SSN 123-45-6789", "ssn 123456789", "routing 021000021", "acct 000123456789"]) {
      expect(looksSensitive(notes)).toBe(true);
      expect(() => repo.updateOnboardingTask(tasks[0].id, { notes })).toThrow(SENSITIVE_MESSAGE);
      expect(() => repo.updateOpportunity(opp.id, { notes })).toThrow(SENSITIVE_MESSAGE);
    }
    expect(JSON.stringify(docOf(repo))).toBe(before);
    expect(looksSensitive("Call (404) 555-0134 on Jan 11, 2027. Badge 4412.")).toBe(false);
  });
});

describe("pre-check", () => {
  it("warns about another offer, and stays quiet when there's nothing to warn about", () => {
    const { repo, opp } = offerFixture();
    expect(precheck(docOf(repo), docOf(repo).opportunities[0], STAGE_IDS.offerAccepted, now)).toEqual([]);
    repo.createOpportunity({ company: "Otherco", roleTitle: "PM", stageId: STAGE_IDS.offer });
    const w = precheck(
      docOf(repo),
      docOf(repo).opportunities.find((o) => o.id === opp.id)!,
      STAGE_IDS.offerAccepted,
      now,
    );
    expect(w.map((x) => x.id)).toEqual(["other-active"]);
    expect(w[0]).toMatchObject({ severity: "high" });
    expect(w[0].why).toMatch(/an offer from Otherco/);
  });

  it("checks walk-away, missing comp, your move and scheduled interviews", () => {
    const { repo, opp } = offerFixture();
    repo.updateSettings({ pay: { daysOffPerYear: 20, healthCoverageCost: 0, walkAwayBase: 150000 } });
    repo.setComp(opp.id, { rateType: "salary", baseMin: 144000 });
    repo.updateOpportunity(opp.id, { ballInCourt: "me", nextAction: "Send signed letter" });
    repo.scheduleInterview({ opportunityId: opp.id, start: "2026-12-10T14:00:00-05:00", durationMinutes: 45, format: "Zoom", interviewers: [] });
    const o = docOf(repo).opportunities[0];
    expect(precheck(docOf(repo), o, STAGE_IDS.offerAccepted, now).map((x) => x.id)).toEqual(["below-walk-away", "your-move", "comp-missing"]);
    expect(precheck(docOf(repo), o, STAGE_IDS.rejected, now).map((x) => x.id)).toEqual(["interviews-scheduled", "your-move"]);
    expect(precheck(docOf(repo), o, STAGE_IDS.interviewing, now)).toEqual([]);
  });
});

describe("offers", () => {
  it("keeps a version when comp changes, and diffs it", () => {
    const { repo, opp } = offerFixture();
    const before = docOf(repo).opportunities[0].comp!;
    repo.setComp(opp.id, { ...before }); // no change, no version
    expect(docOf(repo).opportunities[0].compHistory).toHaveLength(1);
    const next: CompPackage = { ...before, baseMin: 150000, baseMax: 150000, bonus: "15%" };
    repo.setComp(opp.id, next);
    const o = docOf(repo).opportunities[0];
    expect(o.compHistory).toHaveLength(2);
    expect(latestChange(o)!.rows).toEqual([
      { field: "Base Minimum", before: "$144,000", after: "$150,000", difference: "+$6,000 (+4.2%)" },
      { field: "Base Maximum", before: "$144,000", after: "$150,000", difference: "+$6,000 (+4.2%)" },
      { field: "Bonus", before: "10%", after: "15%", difference: "Changed" },
    ]);
    expect(compDiff(null, { rateType: "salary", baseMin: 1 })[0]).toMatchObject({ field: "Rate Type", before: "Not set", difference: "Added" });
  });

  it("states where the offer sits against the posted range", () => {
    const { repo, opp } = offerFixture();
    expect(parseMoneyRange("$150,000 - $190,000")).toEqual({ min: 150000, max: 190000 });
    expect(parseMoneyRange("$45/hr to $55/hr")).toEqual({ min: 45, max: 55 });
    const f = payFairness(docOf(repo), docOf(repo).opportunities[0])!;
    expect(f.lines[0].text).toBe("Below posted range by $6,000");
    repo.updateOpportunity(opp.id, {
      benchmarks: [{ id: crypto.randomUUID(), label: "Levels", min: 140000, max: 160000, source: "Levels survey", date: "2026-11-01" }],
    });
    expect(payFairness(docOf(repo), docOf(repo).opportunities[0])!.lines[1].text).toBe("Within your benchmarks");
    repo.moveOpportunity(opp.id, STAGE_IDS.interviewing);
    expect(payFairness(docOf(repo), docOf(repo).opportunities[0])).toBeNull();
  });
});

describe("built-in reports", () => {
  it("match hand-computed numbers", () => {
    const repo = repoWith();
    const a = repo.createOpportunity({ company: "A", roleTitle: "PM", stageId: STAGE_IDS.watching });
    const b = repo.createOpportunity({ company: "B", roleTitle: "PM", stageId: STAGE_IDS.interviewing });
    repo.createOpportunity({ company: "C", roleTitle: "PM", stageId: STAGE_IDS.offer });
    repo.createOpportunity({ company: "D", roleTitle: "PM", stageId: STAGE_IDS.offerAccepted });
    const e = repo.createOpportunity({ company: "E", roleTitle: "PM", stageId: STAGE_IDS.closed, closedReason: "Withdrew" });
    repo.addEvent({ opportunityId: e.id, type: "offer", channel: "Email", date: "2026-11-20T10:00:00-05:00", summary: "Offer" });
    repo.scheduleInterview({ opportunityId: b.id, start: "2026-12-01T14:00:00-05:00", durationMinutes: 45, format: "Zoom", interviewers: [] });
    repo.scheduleInterview({ opportunityId: b.id, start: "2026-12-03T14:00:00-05:00", durationMinutes: 45, format: "Zoom", interviewers: [] });
    repo.scheduleInterview({ opportunityId: b.id, start: "2026-11-18T14:00:00-05:00", durationMinutes: 45, format: "Zoom", interviewers: [] });
    repo.scheduleInterview({ opportunityId: b.id, start: "2026-12-20T14:00:00-05:00", durationMinutes: 45, format: "Zoom", interviewers: [] });
    void a;
    const doc = docOf(repo);

    const groups = builtinReport(doc, "pipeline-by-group", now);
    expect(groups.rows.map((r) => [r.label, r.value])).toEqual([
      ["Prospecting", 1],
      ["Active", 2],
      ["Placed", 1],
      ["Closed", 1],
    ]);

    const weeks = builtinReport(doc, "interviews-per-week", now);
    expect(weeks.rows).toHaveLength(8);
    expect(weeks.rows.at(-1)).toMatchObject({ label: "Week of Dec 7", value: 0 });
    expect(weeks.rows.at(-2)).toMatchObject({ label: "Week of Nov 30", value: 2 });
    expect(weeks.rows.at(-3)).toMatchObject({ label: "Week of Nov 23", value: 0 });
    expect(weeks.rows.at(-4)).toMatchObject({ label: "Week of Nov 16", value: 1 });

    const offers = builtinReport(doc, "offers-outcomes", now);
    expect(offers.rows.map((r) => [r.label, r.value])).toEqual([
      ["Still deciding", 1],
      ["Accepted", 1],
      ["Declined or closed", 1],
      ["Rejected or rescinded", 0],
    ]);

    const active = builtinReport(doc, "days-in-active", now);
    expect(active.rows.map((r) => r.label)).toEqual(["Contacted", "Applied / Submitted", "Recruiter Screening", "Interviewing", "Offer"]);
    expect(active.spec).toBeUndefined();

    for (const r of BUILTIN_REPORTS) expect(builtinReport(doc, r.id, now).summary).not.toMatch(/[–—]/);
  });

  it("builds the same report by hand as through Ask C3", () => {
    const doc = buildSeed(now);
    const spec = { metric: "response_rate", groupBy: "resume_version", range: "all", chart: "bar" } as const;
    expect(computeReport(doc, spec, now)).toEqual(computeReport(doc, { metric: "response_rate", groupBy: "resume_version" }, now));
    expect(builtinReport(doc, "response-by-resume", now).rows).toEqual(computeReport(doc, spec, now).rows);
  });
});

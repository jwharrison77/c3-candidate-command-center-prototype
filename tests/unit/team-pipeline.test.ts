import { describe, expect, it } from "vitest";
import { allRequisitions, daysInStage, pipelineCounts, reqSummary, teamMetrics } from "@/lib/team/derive";
import { toDateString } from "@/lib/team/onboarding";
import { addCandidate, addOpening, addRequisition, moveCandidate, setReqStatus } from "@/lib/team/pipeline";
import { teamDocSchema, type TeamDoc } from "@/lib/team/schema";
import { buildTeamSeed } from "@/lib/team/seed";

const NOW = new Date(2026, 11, 6, 12);
const TODAY = toDateString(NOW);

function ok(r: ReturnType<typeof moveCandidate>) {
  if (!r.ok) throw new Error(r.error);
  return r;
}

describe("requisition pipelines", () => {
  const doc = buildTeamSeed(NOW);

  it("seeds unique candidates on real requisitions, with hires linked back", () => {
    expect(new Set(doc.candidates.map((c) => c.id)).size).toBe(doc.candidates.length);
    expect(new Set(doc.candidates.map((c) => c.name)).size).toBe(doc.candidates.length);
    const reqIds = new Set(doc.requisitions.map((r) => r.id));
    expect(doc.candidates.every((c) => reqIds.has(c.requisitionId))).toBe(true);
    for (const h of doc.hires.filter((x) => x.requisitionId)) {
      expect(doc.candidates.find((c) => c.hireId === h.id)).toMatchObject({
        stage: "hired",
        requisitionId: h.requisitionId,
      });
    }
  });

  it("counts active candidates per stage, and the funnel across open requisitions", () => {
    expect(pipelineCounts(doc.candidates, "req-rn-lead")).toEqual({
      applied: 4,
      screening: 3,
      interviewing: 2,
      offer: 1,
    });
    // Not selected and withdrawn candidates aren't in the pipeline.
    expect(pipelineCounts(doc.candidates, "req-csr")).toEqual({
      applied: 6,
      screening: 3,
      interviewing: 2,
      offer: 1,
    });
    const open = doc.requisitions.filter((r) => r.status === "open").map((r) => r.id);
    expect(teamMetrics(doc, TODAY).funnel).toEqual(pipelineCounts(doc.candidates, open));
  });

  it("rates health from candidate offers, worst first", () => {
    const list = allRequisitions(doc, TODAY);
    expect(list[0].health).toBe("overdue");
    expect(list.find((s) => s.req.id === "req-payroll")!.health).toBe("at-risk");
    expect(list.find((s) => s.req.id === "req-csr")!.health).toBe("on-track");
    expect(list.at(-1)!.health).toBe("filled");
  });

  it("moves a candidate and resets time in stage", () => {
    const c = doc.candidates.find((x) => x.requisitionId === "req-payroll" && x.stage === "interviewing")!;
    const next = ok(moveCandidate(doc, c.id, "offer", TODAY, "h1")).doc;
    const moved = next.candidates.find((x) => x.id === c.id)!;
    expect(moved.stage).toBe("offer");
    expect(daysInStage(moved, TODAY)).toBe(0);
    // An offer out takes Payroll off At Risk.
    expect(
      reqSummary(
        next,
        next.requisitions.find((r) => r.id === "req-payroll")!,
        TODAY,
      ).health,
    ).toBe("on-track");
  });

  it("hiring creates onboarding, fills an opening and closes the requisition at headcount", () => {
    const c = doc.candidates.find((x) => x.requisitionId === "req-hris" && x.stage === "offer")!;
    const r = ok(
      moveCandidate(doc, c.id, "hired", TODAY, "hire-new", {
        startDate: "2026-12-21",
      }),
    );
    expect(r.hire).toMatchObject({
      id: "hire-new",
      name: c.name,
      role: "HRIS Analyst",
      workerType: "employee",
      requisitionId: "req-hris",
      startDate: "2026-12-21",
    });
    expect(r.hire!.tasks.some((t) => t.title.startsWith("Form I-9"))).toBe(true);
    expect(r.doc.hires[0].id).toBe("hire-new");
    expect(r.doc.candidates.find((x) => x.id === c.id)).toMatchObject({
      stage: "hired",
      hireId: "hire-new",
    });
    expect(r.doc.requisitions.find((x) => x.id === "req-hris")).toMatchObject({
      filled: 1,
      offersAccepted: 1,
      status: "filled",
    });
    expect(teamDocSchema.safeParse(r.doc).success).toBe(true);
  });

  it("gives contractors a contractor checklist with the contract end", () => {
    const c = doc.candidates.find((x) => x.requisitionId === "req-data-eng" && x.stage === "interviewing")!;
    const r = ok(
      moveCandidate(doc, c.id, "hired", TODAY, "hire-c", {
        startDate: "2027-01-04",
        endDate: "2027-07-02",
      }),
    );
    expect(r.hire).toMatchObject({
      workerType: "contractor",
      endDate: "2027-07-02",
    });
    expect(r.hire!.tasks.some((t) => t.title.includes("W-9"))).toBe(true);
    expect(r.hire!.tasks.some((t) => t.title.includes("I-9"))).toBe(false);
  });

  it("refuses a hire without a start date, with no openings, or a second move once hired", () => {
    const c = doc.candidates.find((x) => x.requisitionId === "req-hris" && x.stage === "offer")!;
    expect(moveCandidate(doc, c.id, "hired", TODAY, "h")).toMatchObject({
      ok: false,
    });
    const filled = ok(
      moveCandidate(doc, c.id, "hired", TODAY, "h", {
        startDate: "2026-12-21",
      }),
    ).doc;
    const other = filled.candidates.find((x) => x.requisitionId === "req-hris" && x.stage === "interviewing")!;
    expect(
      moveCandidate(filled, other.id, "hired", TODAY, "h2", {
        startDate: "2026-12-21",
      }),
    ).toMatchObject({
      ok: false,
      error: expect.stringContaining("Add an opening"),
    });
    expect(moveCandidate(filled, c.id, "applied", TODAY, "h3")).toMatchObject({
      ok: false,
    });
    // Adding an opening reopens the role so the next hire can go through.
    const reopened = addOpening(filled, "req-hris");
    expect(reopened.requisitions.find((x) => x.id === "req-hris")).toMatchObject({ headcount: 2, status: "open" });
    expect(
      moveCandidate(reopened, other.id, "hired", TODAY, "h2", {
        startDate: "2026-12-21",
      }).ok,
    ).toBe(true);
  });

  it("counts a declined offer only when an offer is withdrawn", () => {
    const offer = doc.candidates.find((x) => x.requisitionId === "req-rn-lead" && x.stage === "offer")!;
    const applied = doc.candidates.find((x) => x.requisitionId === "req-rn-lead" && x.stage === "applied")!;
    const before = doc.requisitions.find((r) => r.id === "req-rn-lead")!.offersDeclined;
    const a = ok(moveCandidate(doc, offer.id, "withdrew", TODAY, "h")).doc;
    expect(a.requisitions.find((r) => r.id === "req-rn-lead")!.offersDeclined).toBe(before + 1);
    const b = ok(moveCandidate(doc, applied.id, "withdrew", TODAY, "h")).doc;
    expect(b.requisitions.find((r) => r.id === "req-rn-lead")!.offersDeclined).toBe(before);
  });

  it("opens requisitions, adds candidates and pauses work", () => {
    let d: TeamDoc = addRequisition(
      doc,
      {
        title: "Lab Tech",
        department: "Lab",
        hiringManager: "A",
        recruiter: "B",
        location: "Remote, US",
        workState: "NY",
        workerType: "employee",
        headcount: 2,
        priority: "high",
        targetStartDate: "2027-02-01",
      },
      "req-new",
      TODAY,
    );
    expect(d.requisitions[0]).toMatchObject({
      id: "req-new",
      status: "open",
      filled: 0,
      openedAt: TODAY,
    });
    d = addCandidate(d, { requisitionId: "req-new", name: "Test Person", source: "Referral" }, "cand-new", TODAY);
    expect(pipelineCounts(d.candidates, "req-new").applied).toBe(1);
    d = setReqStatus(d, "req-new", "on-hold");
    expect(reqSummary(d, d.requisitions[0], TODAY).health).toBe("on-hold");
    expect(teamDocSchema.safeParse(d).success).toBe(true);
  });
});

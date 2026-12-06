import { describe, expect, it } from "vitest";
import { attentionItems, hireProgress, periodMetrics, reqHealth, teamMetrics } from "@/lib/team/derive";
import { addBusinessDays, createHire, daysBetween, tasksFromTemplate, toDateString } from "@/lib/team/onboarding";
import { teamDocSchema, type Requisition } from "@/lib/team/schema";
import { buildTeamSeed } from "@/lib/team/seed";
import { WORK_STATES } from "@/lib/team/state-rules";

const NOW = new Date(2026, 11, 6, 12); // Sunday, Dec 6 2026, local time
const TODAY = toDateString(NOW);

describe("onboarding deadlines", () => {
  it("counts business days, skipping weekends", () => {
    expect(addBusinessDays("2026-12-04", 3)).toBe("2026-12-09"); // Fri + 3 business days is Wed
    expect(addBusinessDays("2026-12-07", 3)).toBe("2026-12-10"); // Mon to Thu
    expect(daysBetween("2026-12-01", "2026-12-06")).toBe(5);
  });

  it("gives employees an I-9 on day 1 and day 3, and contractors a W-9 and no I-9", () => {
    const emp = tasksFromTemplate("employee", "2026-12-04", "e", "OH");
    expect(emp.find((t) => t.title.startsWith("Form I-9 Section 1"))).toMatchObject({ dueDate: "2026-12-04", compliance: true, phase: "day-1" });
    expect(emp.find((t) => t.title.startsWith("Form I-9 Section 2"))).toMatchObject({ dueDate: "2026-12-09", compliance: true });
    expect(emp.some((t) => t.title.includes("W-4"))).toBe(true);

    const con = tasksFromTemplate("contractor", "2026-12-14", "c", "OH");
    expect(con.some((t) => t.title.includes("I-9") || t.title.includes("W-4"))).toBe(false);
    expect(con.find((t) => t.title.includes("W-9"))).toMatchObject({ dueDate: "2026-12-09", compliance: true, phase: "before-start" });
    expect(con.find((t) => t.title.includes("classification"))?.compliance).toBe(true);
  });

  it("creates a hire with unique task ids from the template", () => {
    const h = createHire({ name: "A", role: "B", department: "C", manager: "D", workerType: "employee", workState: "OH", startDate: "2027-01-04" }, "x");
    expect(new Set(h.tasks.map((t) => t.id)).size).toBe(h.tasks.length);
    expect(h.tasks.every((t) => !t.doneAt)).toBe(true);
  });

  it("has no en or em dashes in any task text", () => {
    const text = JSON.stringify([...WORK_STATES.flatMap((st) => [tasksFromTemplate("employee", TODAY, "e", st), tasksFromTemplate("contractor", TODAY, "c", st)]), buildTeamSeed(NOW)]);
    expect(text).not.toMatch(/[–—]/);
  });
});

describe("seed and metrics", () => {
  const doc = buildTeamSeed(NOW);

  it("is a valid team document with relative dates", () => {
    expect(teamDocSchema.safeParse(doc).success).toBe(true);
    expect(doc.history).toHaveLength(12);
    expect(doc.history.at(-1)!.month).toBe("2026-12");
  });

  it("puts overdue compliance first in the attention list", () => {
    const items = attentionItems(doc, TODAY);
    expect(items[0].status).toBe("overdue");
    const titles = items.filter((i) => i.status === "overdue").map((i) => i.title);
    expect(titles).toEqual(expect.arrayContaining(["Form I-9 Section 2 verified", "Form W-9 received", "Labor law posters updated"]));
    expect(items.every((i) => daysBetween(TODAY, i.dueDate) <= 7)).toBe(true);
  });

  it("tracks progress and overdue compliance per hire", () => {
    const jordan = doc.hires.find((h) => h.name === "Jordan Pike")!;
    const p = hireProgress(jordan, TODAY);
    expect(p.startsIn).toBe(-6);
    expect(p.overdueCompliance).toBe(2); // I-9 Section 2 and E-Verify
    expect(p.done).toBeLessThan(p.total);
  });

  it("rates requisition health from the target start and offers", () => {
    const base = doc.requisitions[0];
    const r = (patch: Partial<Requisition>): Requisition => ({ ...base, status: "open", headcount: 2, filled: 0, ...patch });
    expect(reqHealth(r({ targetStartDate: "2026-12-01" }), TODAY, 1)).toBe("overdue");
    expect(reqHealth(r({ targetStartDate: "2026-12-20" }), TODAY, 0)).toBe("at-risk");
    expect(reqHealth(r({ targetStartDate: "2026-12-20" }), TODAY, 1)).toBe("on-track");
    expect(reqHealth(r({ filled: 2 }), TODAY, 0)).toBe("filled");
    expect(reqHealth(r({ status: "on-hold" }), TODAY, 0)).toBe("on-hold");
  });

  it("summarizes periods with a hire-weighted time to fill", () => {
    const h = [
      { month: "2026-10", hires: 2, avgDaysToFill: 40 },
      { month: "2026-11", hires: 1, avgDaysToFill: 10 },
      { month: "2026-12", hires: 3, avgDaysToFill: 30 },
    ];
    expect(periodMetrics(h, "month")).toEqual({ hires: 3, avgDaysToFill: 30, previousHires: 1, previousAvgDaysToFill: 10 });
    expect(periodMetrics(h, "quarter")).toMatchObject({ hires: 6, avgDaysToFill: 30, previousHires: null }) // (2x40 + 1x10 + 3x30) / 6;
  });

  it("counts openings, acceptance and everything overdue", () => {
    const m = teamMetrics(doc, TODAY);
    expect(m.openReqs).toBe(6);
    expect(m.openings).toBe(9);
    expect(m.offerAcceptance).toBe(64);
    expect(m.overdueAll).toBeGreaterThanOrEqual(m.overdueCompliance);
  });
});

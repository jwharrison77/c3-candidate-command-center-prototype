import { describe, expect, it } from "vitest";
import { addMonths, tasksFromTemplate, toDateString } from "@/lib/team/onboarding";
import { ruleSource, STATE_RULES, WORK_STATES } from "@/lib/team/state-rules";
import { buildTeamSeed } from "@/lib/team/seed";

const START = "2027-01-04";
const byKey = (tasks: ReturnType<typeof tasksFromTemplate>, key: string) => tasks.find((t) => t.id === `h-${key}`);

describe("state rules", () => {
  it("adds months without spilling into the next month", () => {
    expect(addMonths("2027-01-04", 6)).toBe("2027-07-04");
    expect(addMonths("2026-08-31", 6)).toBe("2027-02-28");
  });

  it("names the state's withholding form, and leaves it out where there's no income tax", () => {
    expect(byKey(tasksFromTemplate("employee", START, "h", "OH"), "state-w4")).toMatchObject({ title: "Ohio Form IT 4 submitted", rule: { state: "OH", key: "withholding" } });
    expect(byKey(tasksFromTemplate("employee", START, "h", "NY"), "state-w4")?.title).toBe("New York Form IT-2104 submitted");
    expect(byKey(tasksFromTemplate("employee", START, "h", "TX"), "state-w4")).toBeUndefined();
  });

  it("sets the new-hire report due date from the state's window", () => {
    expect(byKey(tasksFromTemplate("employee", START, "h", "OH"), "new-hire-report")).toMatchObject({ dueDate: "2027-01-24", compliance: true, rule: { state: "OH", key: "new-hire-report" } });
    expect(byKey(tasksFromTemplate("employee", START, "h", "MA"), "new-hire-report")?.dueDate).toBe("2027-01-18");
  });

  it("adds required training: California within 6 months, New York with a suggested date and a policy at hire", () => {
    const ca = byKey(tasksFromTemplate("employee", START, "h", "CA"), "state-training");
    expect(ca).toMatchObject({ phase: "month-6", dueDate: "2027-07-04", compliance: true });
    expect(ca?.suggestedDate).toBeUndefined();
    const ny = tasksFromTemplate("employee", START, "h", "NY");
    expect(byKey(ny, "state-training")).toMatchObject({ suggestedDate: true, dueDate: "2027-02-03" });
    expect(byKey(ny, "state-at-hire-0")).toMatchObject({ phase: "day-1", dueDate: START, compliance: true });
    expect(byKey(tasksFromTemplate("employee", START, "h", "OH"), "state-training")).toBeUndefined();
  });

  it("reports contractors where the state requires it, without employee forms", () => {
    for (const st of WORK_STATES) {
      const tasks = tasksFromTemplate("contractor", START, "h", st);
      expect(byKey(tasks, "state-report")).toMatchObject({ rule: { state: st, key: "contractor-report" } });
      expect(tasks.some((t) => /I-9|W-4|withholding/i.test(t.title))).toBe(false);
    }
  });

  it("gives every rule an official https source", () => {
    for (const st of WORK_STATES) {
      for (const key of ["new-hire-report", "contractor-report"] as const) expect(ruleSource(st, key)?.url).toMatch(/^https:\/\//);
      const r = STATE_RULES[st];
      for (const src of [r.withholding?.source, r.training?.source, ...(r.atHire ?? []).map((a) => a.source)]) if (src) expect(src.url).toMatch(/^https:\/\//);
    }
    expect(JSON.stringify(STATE_RULES)).not.toMatch(/[–—]/);
  });

  it("seeds hires in the same state as their requisition", () => {
    const doc = buildTeamSeed(new Date(2026, 11, 6, 12));
    for (const h of doc.hires) {
      const req = doc.requisitions.find((r) => r.id === h.requisitionId);
      if (req) expect(h.workState).toBe(req.workState);
      expect(h.tasks.filter((t) => t.rule).every((t) => t.rule!.state === h.workState)).toBe(true);
    }
    const kenji = doc.hires.find((h) => h.id === "hire-kenji")!;
    expect(kenji.tasks.find((t) => t.rule?.key === "contractor-report")?.title).toBe("California new-hire report filed for this contractor");
    expect(kenji.tasks.find((t) => t.rule?.key === "contractor-report")?.detail).not.toMatch(/W-4|DE 34/);
    expect(toDateString(new Date(2026, 11, 6))).toBe("2026-12-06");
  });
});

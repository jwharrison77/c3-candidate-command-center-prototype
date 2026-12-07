import { describe, expect, it } from "vitest";
import { addDays, toDateString } from "@/lib/team/onboarding";
import { moveCandidate } from "@/lib/team/pipeline";
import { canSeePay, canSeeRehire, scopeDoc } from "@/lib/team/roles";
import { filterRoster, rosterRows, sortRoster } from "@/lib/team/roster";
import { teamDocSchema } from "@/lib/team/schema";
import { buildTeamSeed } from "@/lib/team/seed";

const NOW = new Date(2026, 11, 6, 12);
const today = toDateString(NOW);
const doc = buildTeamSeed(NOW);
const rows = rosterRows(doc, doc, today);
const row = (name: string) => rows.find((r) => r.name === name)!;

describe("people roster", () => {
  it("seeds valid workers with pay, and offer pay on candidates with an offer", () => {
    expect(teamDocSchema.safeParse(doc).success).toBe(true);
    expect(doc.candidates.filter((c) => c.stage === "offer").every((c) => c.salary || c.payRate)).toBe(true);
    expect(doc.workers.filter((w) => w.workerType === "contractor").every((w) => w.payRate && w.billRate)).toBe(true);
  });

  it("lists candidates, employees and contractors, with each hire once", () => {
    expect(new Set(rows.map((r) => r.kind))).toEqual(new Set(["candidate", "employee", "contractor"]));
    expect(rows.filter((r) => r.name === "Jordan Pike")).toHaveLength(1);
    expect(row("Jordan Pike")).toMatchObject({ kind: "employee", payRate: 19.5, href: "/team/onboarding/#hire-hire-jordan" });
    expect(row("Kenji Moreau")).toMatchObject({ kind: "contractor", billRate: 105, status: { kind: "active" } });
    expect(row("Kenji Moreau").contractEnd).toBeTruthy();
  });

  it("works out status from hire and termination dates", () => {
    expect(row("Marco Ellison").status.kind).toBe("starting");
    expect(row("Glen Hartley")).toMatchObject({ status: { kind: "leaving" }, current: true, terminationDate: addDays(today, 12) });
    expect(row("Dylan Prescott")).toMatchObject({ status: { kind: "former" }, current: false, rehire: "not-eligible" });
  });

  it("shows a returning candidate's rehire status, even to a recruiter who can't see workers", () => {
    const returning = doc.workers.find((w) => w.id === "w-returning-rn")!;
    const cand = doc.candidates.find((c) => c.name === returning.name && c.stage === "applied")!;
    const recruiter = { role: "recruiter" as const, person: "Milo Vance" };
    const scoped = scopeDoc(doc, recruiter);
    expect(scoped.workers).toEqual([]);
    const theirs = rosterRows(scoped, doc, today);
    expect(theirs.every((r) => r.kind === "candidate")).toBe(true);
    expect(theirs.find((r) => r.id === cand.id)).toMatchObject({ rehire: "eligible", formerUntil: "2024-09-27" });
    expect(canSeePay(recruiter)).toBe(false);
    expect(canSeeRehire(recruiter)).toBe(true);
  });

  it("shows hiring managers their own reports and keeps pay and rehire status from them", () => {
    const viewer = { role: "hiring-manager" as const, person: "Lena Fairbanks" };
    const scoped = scopeDoc(doc, viewer);
    expect(scoped.workers.map((w) => w.name).sort()).toEqual(["Dylan Prescott", "Jordan Pike", "Ruth Abernathy"]);
    expect(canSeePay(viewer) || canSeeRehire(viewer)).toBe(false);
    expect(scopeDoc(doc, { role: "it" }).workers).toEqual([]);
  });

  it("includes a hire made in the demo before they have a worker record", () => {
    const cand = doc.candidates.find((c) => c.requisitionId === "req-payroll" && c.stage === "interviewing")!;
    const moved = moveCandidate(doc, cand.id, "hired", today, "hire-new", { startDate: addDays(today, 14) });
    if (!moved.ok) throw new Error(moved.error);
    const after = rosterRows(moved.doc, moved.doc, today).filter((r) => r.name === cand.name);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ kind: "employee", status: { kind: "starting" }, href: "/team/onboarding/#hire-hire-new" });
  });

  it("filters by type, current or former, and search, and sorts with empty values last", () => {
    expect(filterRoster(rows, { kind: "all", show: "former", query: "" }).every((r) => !r.current)).toBe(true);
    expect(
      filterRoster(rows, { kind: "contractor", show: "everyone", query: "" })
        .map((r) => r.name)
        .sort(),
    ).toEqual(["Adaeze Brooks", "Kenji Moreau", "Rafael Okonkwo"]);
    expect(filterRoster(rows, { kind: "all", show: "current", query: "  payroll  manager" }).map((r) => r.name)).toEqual(["Elliot Brandt"]);
    const bySalary = sortRoster(rows, "salary", "desc");
    expect(bySalary[0].name).toBe("Dana Whitlock");
    expect(bySalary.at(-1)!.salary).toBeUndefined();
    expect(sortRoster(rows, "salary", "asc").at(-1)!.salary).toBeUndefined();
  });
});

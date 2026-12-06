import { describe, expect, it } from "vitest";
import { attentionItems, teamMetrics } from "@/lib/team/derive";
import { toDateString } from "@/lib/team/onboarding";
import { canAddHire, canCheckTask, canManagePipeline, canSee, parseViewer, peopleFor, resolveViewer, scopeDoc } from "@/lib/team/roles";
import { teamDocSchema } from "@/lib/team/schema";
import { buildTeamSeed } from "@/lib/team/seed";

const NOW = new Date(2026, 11, 6, 12);
const TODAY = toDateString(NOW);

describe("role-based views", () => {
  const doc = buildTeamSeed(NOW);

  it("lists recruiters and hiring managers to view as", () => {
    expect(peopleFor(doc, "recruiter")).toEqual(["Ava Lindqvist", "Milo Vance", "Priya Natarajan"]);
    expect(peopleFor(doc, "hiring-manager")).toContain("Lena Fairbanks");
    expect(peopleFor(doc, "it")).toEqual([]);
  });

  it("falls back to someone who exists, and to HR Admin for bad stored values", () => {
    expect(resolveViewer(doc, { role: "recruiter", person: "Nobody" })).toEqual({ role: "recruiter", person: "Ava Lindqvist" });
    expect(resolveViewer(doc, { role: "it", person: "Milo Vance" })).toEqual({ role: "it" });
    expect(parseViewer("not json")).toEqual({ role: "hr-admin" });
    expect(parseViewer(JSON.stringify({ role: "ceo" }))).toEqual({ role: "hr-admin" });
  });

  it("gives HR Admin everything", () => {
    expect(scopeDoc(doc, { role: "hr-admin" })).toBe(doc);
  });

  it("shows a recruiter only their requisitions and candidates, and no onboarding or compliance", () => {
    const d = scopeDoc(doc, { role: "recruiter", person: "Milo Vance" });
    expect(d.requisitions.map((r) => r.id).sort()).toEqual(["req-csr", "req-rn-lead"]);
    expect(d.candidates.every((c) => c.requisitionId === "req-csr" || c.requisitionId === "req-rn-lead")).toBe(true);
    expect(d.hires).toEqual([]);
    expect(d.compliance).toEqual([]);
    expect(teamDocSchema.safeParse(d).success).toBe(true);
  });

  it("shows a hiring manager their requisitions and their own new hires", () => {
    const d = scopeDoc(doc, { role: "hiring-manager", person: "Lena Fairbanks" });
    expect(d.requisitions.map((r) => r.id)).toEqual(["req-csr"]);
    expect(d.hires.map((h) => h.name).sort()).toEqual(["Jordan Pike", "Ruth Abernathy"]);
    expect(attentionItems(d, TODAY).every((a) => a.context.startsWith("Jordan Pike") || a.context.startsWith("Ruth Abernathy"))).toBe(true);
  });

  it("shows IT only equipment and access tasks, for every new hire", () => {
    const d = scopeDoc(doc, { role: "it" });
    expect(d.requisitions).toEqual([]);
    expect(d.hires.length).toBe(doc.hires.length);
    expect(d.hires.every((h) => h.tasks.every((t) => t.owner === "it"))).toBe(true);
    expect(teamMetrics(d, TODAY).openings).toBe(0);
  });

  it("limits what each role can open and change", () => {
    const hr = { role: "hr-admin" } as const;
    const rec = { role: "recruiter", person: "Milo Vance" } as const;
    const mgr = { role: "hiring-manager", person: "Lena Fairbanks" } as const;
    const it_ = { role: "it" } as const;
    expect([hr, rec, mgr, it_].map((v) => canSee(v, "requisitions"))).toEqual([true, true, true, false]);
    expect([hr, rec, mgr, it_].map((v) => canSee(v, "onboarding"))).toEqual([true, false, true, true]);
    expect([hr, rec, mgr, it_].map((v) => canSee(v, "compliance"))).toEqual([true, false, false, false]);
    expect([hr, rec, mgr, it_].map(canManagePipeline)).toEqual([true, true, false, false]);
    expect([hr, rec, mgr, it_].map(canAddHire)).toEqual([true, false, false, false]);

    const tasks = doc.hires[0].tasks;
    const byOwner = (o: string) => tasks.find((t) => t.owner === o)!;
    expect(canCheckTask(mgr, byOwner("manager"))).toBe(true);
    expect(canCheckTask(mgr, byOwner("hr"))).toBe(false);
    expect(canCheckTask(it_, byOwner("it"))).toBe(true);
    expect(canCheckTask(it_, byOwner("new-hire"))).toBe(false);
    expect(canCheckTask(hr, byOwner("new-hire"))).toBe(true);
  });
});

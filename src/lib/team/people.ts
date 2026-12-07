import type { Viewer } from "@/lib/team/roles";
import type { Hire, TaskOwner, TeamDoc } from "@/lib/team/schema";

/**
 * Everyone who can be assigned onboarding work, with their department: HR,
 * IT and Finance team members, recruiters and hiring managers from the
 * requisitions, and the new hire for their own forms.
 */

export const DEPARTMENTS = ["manager", "recruiting", "hr", "it", "finance", "new-hire"] as const;
export type Department = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_LABELS: Record<Department, string> = {
  manager: "Hiring Manager",
  recruiting: "Recruiting",
  hr: "HR",
  it: "IT",
  finance: "Finance",
  "new-hire": "New Hire",
};

export interface Person {
  name: string;
  department: Department;
}

const byName = (a: Person, b: Person) => a.name.localeCompare(b.name);

/** People who can take a hire's tasks, grouped by department. The task owner's department comes first. */
export function directory(doc: TeamDoc, hire: Pick<Hire, "name" | "manager">, first?: TaskOwner): { department: Department; people: Person[] }[] {
  const managers = new Set([hire.manager, ...doc.requisitions.map((r) => r.hiringManager), ...doc.hires.map((h) => h.manager)]);
  const recruiters = new Set(doc.requisitions.map((r) => r.recruiter));
  const people: Person[] = [
    ...[...managers].map((name) => ({ name, department: "manager" as const })),
    ...[...recruiters].map((name) => ({ name, department: "recruiting" as const })),
    ...doc.members.map((m) => ({ name: m.name, department: m.group })),
    { name: hire.name, department: "new-hire" },
  ];
  const order = first ? [first as Department, ...DEPARTMENTS.filter((d) => d !== first)] : [...DEPARTMENTS];
  return order.map((department) => ({ department, people: people.filter((p) => p.department === department).sort(byName) })).filter((g) => g.people.length);
}

/** Everyone on staff who can be mentioned or shared with: everyone in the directory but new hires, by name. */
export function staff(doc: TeamDoc): Person[] {
  const seen = new Set<string>();
  const out: Person[] = [];
  for (const g of directory(doc, { name: "", manager: doc.requisitions[0]?.hiringManager ?? "" })) {
    if (g.department === "new-hire") continue;
    for (const p of g.people) {
      if (!p.name || seen.has(p.name)) continue;
      seen.add(p.name);
      out.push(p);
    }
  }
  return out;
}

/** "Sam Reyes (IT)" for anyone on staff, without a hire to look up against. */
export function staffLabel(doc: TeamDoc, name: string): string {
  const p = staff(doc).find((x) => x.name === name);
  return p ? `${name} (${DEPARTMENT_LABELS[p.department]})` : name;
}

/** A person's department for this hire, or null for someone not in the directory. */
export function departmentOf(doc: TeamDoc, hire: Pick<Hire, "name" | "manager">, name: string): Department | null {
  if (name === hire.name) return "new-hire";
  for (const g of directory(doc, hire)) if (g.people.some((p) => p.name === name)) return g.department;
  return null;
}

/** "Sam Reyes (IT)", or just the name when the department isn't known. */
export function withDepartment(doc: TeamDoc, hire: Pick<Hire, "name" | "manager">, name: string): string {
  const d = departmentOf(doc, hire, name);
  return d ? `${name} (${DEPARTMENT_LABELS[d]})` : name;
}

/**
 * Who is making a change, for the completion record. Recruiters and hiring
 * managers are viewed as a named person. In this demo HR Admin and IT act as
 * the first member of their team; a real product would use the signed-in user.
 */
export function actorName(doc: TeamDoc, viewer: Viewer): string {
  if (viewer.person) return viewer.person;
  const group = viewer.role === "it" ? "it" : "hr";
  return doc.members.find((m) => m.group === group)?.name ?? (viewer.role === "it" ? "IT" : "HR Admin");
}

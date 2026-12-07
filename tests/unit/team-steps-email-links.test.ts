import { describe, expect, it } from "vitest";
import { linkList, normalizeUrl, validateLinks } from "@/lib/links";
import { parseImportJson, planMerge } from "@/lib/merge";
import { buildSeed } from "@/lib/seed";
import { assignStep, assignTask, createHire, stepProgress, toDateString, toggleStep, toggleTaskDone } from "@/lib/team/onboarding";
import { actorName, DEPARTMENT_LABELS, directory, withDepartment } from "@/lib/team/people";
import { addCandidate, moveCandidate, setCandidateLinks } from "@/lib/team/pipeline";
import { canAssign, canCheckStep, canCheckTask, scopeDoc } from "@/lib/team/roles";
import { teamDocSchema } from "@/lib/team/schema";
import { buildTeamSeed } from "@/lib/team/seed";
import { buildWelcomeEmail, I9_DOCUMENTS_URL, mailtoHref } from "@/lib/team/welcome-email";

const NOW = new Date(2026, 11, 6, 12);
const TODAY = toDateString(NOW);

describe("profile links", () => {
  it("adds https:// when it's missing and keeps only web addresses", () => {
    expect(normalizeUrl("github.com/avery")).toBe("https://github.com/avery");
    expect(normalizeUrl(" https://www.linkedin.com/in/avery ")).toBe("https://www.linkedin.com/in/avery");
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("data:text/html,hi")).toBeNull();
    expect(normalizeUrl("not a link")).toBeNull();
    expect(normalizeUrl("")).toBeNull();
  });

  it("reports a field that isn't a web address and cleans the rest", () => {
    const r = validateLinks({ linkedin: "linkedin.com/in/a", github: "javascript:x", other: "  " });
    expect(r.links).toEqual({ linkedin: "https://linkedin.com/in/a" });
    expect(r.errors.github).toMatch(/^Enter a web address/);
  });

  it("lists links in a fixed order and drops unsafe ones saved some other way", () => {
    expect(linkList({ other: "example.com", linkedin: "https://linkedin.com/in/a", github: "javascript:x" }).map((l) => l.kind)).toEqual(["linkedin", "other"]);
  });
});

describe("tasks shared by several teams", () => {
  const doc = buildTeamSeed(NOW);
  const marco = doc.hires.find((h) => h.id === "hire-marco")!;
  const accounts = marco.tasks.find((t) => t.key === "accounts")!;

  it("splits account setup into IT, HR and Finance steps with named people", () => {
    expect(accounts.steps?.map((s) => [s.owner, s.assignee])).toEqual([
      ["it", "Sam Reyes"],
      ["hr", "Teresa Quintero"],
      ["finance", "Elliot Brandt"],
    ]);
    expect(stepProgress(accounts)).toEqual({ done: 1, total: 3 });
    expect(accounts.doneAt).toBeUndefined();
  });

  it("is done only when every step is, and undone when one is reopened", () => {
    let t = accounts;
    const c = (by: string, minute: number) => ({ by, on: TODAY, at: `${TODAY}T15:${String(minute).padStart(2, "0")}:00.000Z` });
    t = toggleStep(t, t.steps![1].id, c("Teresa Quintero", 1));
    t = toggleStep(t, t.steps![2].id, c("Elliot Brandt", 2));
    // The last step finishes the task, and the task's record is that step's.
    expect(t).toMatchObject({ doneAt: TODAY, completedBy: "Elliot Brandt", completedAt: `${TODAY}T15:02:00.000Z` });
    expect(t.steps![1]).toMatchObject({ completedBy: "Teresa Quintero" });
    t = toggleStep(t, t.steps![1].id, c("Teresa Quintero", 3));
    expect(t).toMatchObject({ doneAt: undefined, completedBy: undefined, completedAt: undefined });
    expect(t.steps![1]).toMatchObject({ doneAt: undefined, completedBy: undefined });
    expect(stepProgress(t)).toEqual({ done: 2, total: 3 });
  });

  it("reassigns a step", () => {
    expect(assignStep(accounts, accounts.steps![0].id, "Noor Haddad").steps![0].assignee).toBe("Noor Haddad");
    expect(assignStep(accounts, accounts.steps![0].id, "").steps![0].assignee).toBeUndefined();
  });

  it("gives contractor steps to the manager where approval is theirs", () => {
    const adaeze = doc.hires.find((h) => h.id === "hire-adaeze")!;
    expect(adaeze.tasks.find((t) => t.key === "vendor")?.steps?.map((s) => s.assignee)).toEqual(["Elliot Brandt", "Imani Rusk"]);
  });

  it("marks finished tasks' steps done in the seed", () => {
    const jordan = doc.hires.find((h) => h.id === "hire-jordan")!;
    const done = jordan.tasks.find((t) => t.key === "accounts")!;
    expect(done.doneAt).toBeDefined();
    expect(done.steps!.every((s) => s.doneAt)).toBe(true);
  });

  it("lets each role check off only its own steps, and only HR Admin assign", () => {
    const [it, hr] = accounts.steps!;
    expect(canCheckTask({ role: "hr-admin" }, accounts)).toBe(false);
    expect(canCheckStep({ role: "it" }, it)).toBe(true);
    expect(canCheckStep({ role: "it" }, hr)).toBe(false);
    expect(canCheckStep({ role: "hr-admin" }, hr)).toBe(true);
    expect(canAssign({ role: "hr-admin" })).toBe(true);
    expect(canAssign({ role: "it" })).toBe(false);
  });

  it("shows IT the shared tasks with an IT step", () => {
    const itView = scopeDoc(doc, { role: "it" });
    expect(itView.hires.find((h) => h.id === "hire-adaeze")?.tasks.map((t) => t.key)).toContain("access");
    expect(itView.hires.flatMap((h) => h.tasks).every((t) => t.owner === "it" || t.steps?.some((s) => s.owner === "it"))).toBe(true);
  });

  it("assigns steps on hires made from the pipeline", () => {
    const offer = doc.candidates.find((c) => c.requisitionId === "req-hris" && c.stage === "offer")!;
    const r = moveCandidate(doc, offer.id, "hired", TODAY, "hire-new", { startDate: "2027-01-04", email: "new.person@example.com" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.hire?.email).toBe("new.person@example.com");
    expect(r.hire?.tasks.find((t) => t.key === "accounts")?.steps?.[0].assignee).toBe("Sam Reyes");
  });
});

describe("single tasks, departments and completion records", () => {
  const doc = buildTeamSeed(NOW);
  const marco = doc.hires.find((h) => h.id === "hire-marco")!;
  const byKey = (k: string) => marco.tasks.find((t) => t.key === k)!;

  it("assigns single tasks by default: the manager, the new hire, or the first person in the team", () => {
    expect(byKey("welcome").assignee).toBe("Renata Okafor");
    expect(byKey("w4").assignee).toBe("Marco Ellison");
    expect(byKey("equipment").assignee).toBe("Sam Reyes");
    expect(byKey("i9-2").assignee).toBe("Teresa Quintero");
    expect(byKey("accounts").assignee).toBeUndefined();
    expect(assignTask(byKey("equipment"), "Milo Vance").assignee).toBe("Milo Vance");
  });

  it("lists everyone by department, with the task owner's department first", () => {
    const groups = directory(doc, marco, "it");
    expect(groups.map((g) => DEPARTMENT_LABELS[g.department])).toEqual(["IT", "Hiring Manager", "Recruiting", "HR", "Finance", "New Hire"]);
    expect(groups[0].people.map((p) => p.name)).toEqual(["Noor Haddad", "Sam Reyes"]);
    expect(withDepartment(doc, marco, "Milo Vance")).toBe("Milo Vance (Recruiting)");
    expect(withDepartment(doc, marco, "Renata Okafor")).toBe("Renata Okafor (Hiring Manager)");
    expect(withDepartment(doc, marco, "Elliot Brandt")).toBe("Elliot Brandt (Finance)");
    expect(withDepartment(doc, marco, "Marco Ellison")).toBe("Marco Ellison (New Hire)");
  });

  it("records who checked a task off and when, and clears it when reopened", () => {
    const c = { by: "Sam Reyes", on: TODAY, at: `${TODAY}T20:41:00.000Z` };
    const done = toggleTaskDone(byKey("equipment"), c);
    expect(done).toMatchObject({ doneAt: TODAY, completedBy: "Sam Reyes", completedAt: c.at });
    expect(toggleTaskDone(done, c)).toMatchObject({ doneAt: undefined, completedBy: undefined, completedAt: undefined });
  });

  it("credits seeded finished work to whoever it was assigned to", () => {
    const jordan = doc.hires.find((h) => h.id === "hire-jordan")!;
    expect(jordan.tasks.find((t) => t.key === "w4")).toMatchObject({ completedBy: "Jordan Pike" });
    expect(jordan.tasks.find((t) => t.key === "accounts")?.completedBy).toBeTruthy();
    expect(jordan.tasks.filter((t) => t.doneAt).every((t) => t.completedAt)).toBe(true);
  });

  it("names the person making a change", () => {
    expect(actorName(doc, { role: "hiring-manager", person: "Lena Fairbanks" })).toBe("Lena Fairbanks");
    expect(actorName(doc, { role: "hr-admin" })).toBe("Teresa Quintero");
    expect(actorName(doc, { role: "it" })).toBe("Sam Reyes");
  });
});

describe("welcome email", () => {
  const doc = buildTeamSeed(NOW);
  const marco = doc.hires.find((h) => h.id === "hire-marco")!;
  const email = buildWelcomeEmail(marco, doc);

  it("is addressed and filled in from the hire's record", () => {
    expect(email.to).toBe("marco.ellison@example.com");
    expect(email.subject).toBe("Welcome to Northbeam Health, Marco: your first day on Thursday, December 10, 2026");
    expect(email.body).toContain("Where: Columbus, OH. Check in at reception and ask for Renata Okafor.");
    expect(email.body).toContain("Your manager: Renata Okafor");
  });

  it("leaves the choice of I-9 documents to the employee and asks for nothing sensitive by email", () => {
    expect(email.body).toContain("You choose which documents to bring");
    expect(email.body).toContain(I9_DOCUMENTS_URL);
    expect(email.body).toContain("Please don't email your Social Security number");
  });

  it("describes remote starts", () => {
    const remote = createHire({ name: "Remy Doe", role: "Payroll Specialist", department: "Finance", manager: "Grant Holloway", workerType: "employee", workState: "TX", startDate: "2027-01-04" }, "h-r", doc.members);
    expect(buildWelcomeEmail({ ...remote, requisitionId: "req-payroll" }, doc).body).toMatch(/Where: Remote\./);
  });

  it("opens in an email app with CRLF line breaks", () => {
    const href = mailtoHref(email);
    expect(href.startsWith("mailto:marco.ellison@example.com?subject=Welcome%20to")).toBe(true);
    expect(href).toContain("%0D%0A");
    expect(mailtoHref({ ...email, to: "not an email" }).startsWith("mailto:?subject=")).toBe(true);
  });
});

describe("candidate links", () => {
  const doc = buildTeamSeed(NOW);

  it("seeds links on reserved example domains, and the seed still validates", () => {
    const urls = doc.candidates.flatMap((c) => Object.values(c.links ?? {}));
    expect(urls.length).toBeGreaterThan(10);
    expect(urls.every((u) => new URL(u!).hostname.endsWith(".example") || new URL(u!).hostname.endsWith(".example.com"))).toBe(true);
    expect(teamDocSchema.safeParse(doc).success).toBe(true);
  });

  it("adds, replaces and clears a candidate's links", () => {
    const added = addCandidate(doc, { requisitionId: "req-csr", name: "Test Person", source: "Referral", links: { github: "https://github.com/t" } }, "c-new", TODAY);
    expect(added.candidates.at(-1)?.links).toEqual({ github: "https://github.com/t" });
    const replaced = setCandidateLinks(added, "c-new", { linkedin: "https://linkedin.com/in/t" });
    expect(replaced.candidates.at(-1)?.links).toEqual({ linkedin: "https://linkedin.com/in/t" });
    expect(setCandidateLinks(replaced, "c-new", {}).candidates.at(-1)?.links).toBeUndefined();
  });
});

describe("job search links", () => {
  it("imports contact links alongside LinkedIn", () => {
    const current = buildSeed();
    const parsed = parseImportJson(
      JSON.stringify({
        schemaVersion: 1,
        kind: "c3-additions",
        contacts: [{ ref: "c1", name: "Robin Example", type: "recruiter", linkedinUrl: "https://linkedin.com/in/robin", links: { github: "https://github.com/robin" } }],
        opportunities: [{ company: "Northwind Example", roleTitle: "PM", stageId: "applied", contactRefs: ["c1"] }],
      }),
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const r = planMerge(current, parsed);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.doc.contacts.find((c) => c.name === "Robin Example")).toMatchObject({ linkedinUrl: "https://linkedin.com/in/robin", links: { github: "https://github.com/robin" } });
  });
});

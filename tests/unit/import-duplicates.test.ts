import { describe, expect, it } from "vitest";
import { ADDITIONS_KIND, findPossibleMatch, parseImportJson, planMerge, titlesLookAlike, type ImportInput } from "@/lib/merge";
import { STAGE_IDS, type C3Document } from "@/lib/schema";
import { Repository, createEmptyDocument } from "@/lib/store/repository";
import { createMemoryDocumentStore } from "@/lib/store/storage";

const NOW = new Date("2026-12-10T12:00:00-05:00").toISOString();

function repoWith(doc: C3Document = createEmptyDocument(NOW)) {
  return new Repository(createMemoryDocumentStore(JSON.stringify(doc)));
}
function docOf(repo: Repository): C3Document {
  const s = repo.getState();
  if (s.status !== "ready") throw new Error("not ready");
  return s.doc;
}

// ---------------------------------------------------------------------------

describe("titlesLookAlike and findPossibleMatch", () => {
  it("matches a title that contains the other once parentheses are set aside", () => {
    expect(titlesLookAlike("Senior Product Manager", "Senior Product Manager, HR Tech (contract via Optomi)")).toBe(true);
    expect(titlesLookAlike("Product Manager, Qnect IQ / Quanta (QRR-4826)", "Product Manager, Qnect IQ / Quanta")).toBe(true);
    expect(titlesLookAlike("Senior  product manager", "SENIOR PRODUCT MANAGER (remote)")).toBe(true);
  });

  it("does not match partial words or unrelated titles", () => {
    expect(titlesLookAlike("PM", "PMO Lead")).toBe(false);
    expect(titlesLookAlike("Data Engineer", "Senior Product Manager")).toBe(false);
    expect(titlesLookAlike("(Contract)", "Product Manager")).toBe(false);
  });

  it("requires the same company", () => {
    const tracked = [{ company: "ADP", roleTitle: "Senior Product Manager, HR Tech (contract via Optomi)" }];
    expect(findPossibleMatch(tracked, { company: "adp ", roleTitle: "Senior Product Manager" })).toBe(tracked[0]);
    expect(findPossibleMatch(tracked, { company: "Paychex", roleTitle: "Senior Product Manager" })).toBeUndefined();
    expect(findPossibleMatch([{ company: "Acme", roleTitle: "Senior Product Manager" }], { company: "Globex", roleTitle: "Product Manager" })).toBeUndefined();
    expect(findPossibleMatch(tracked, { company: "ADP", roleTitle: "Payroll Specialist" })).toBeUndefined();
  });
});

describe("planMerge possible matches", () => {
  function base() {
    const repo = repoWith();
    const adp = repo.createOpportunity({ company: "ADP", roleTitle: "Senior Product Manager, HR Tech (contract via Optomi)", stageId: STAGE_IDS.interviewing, ballInCourt: "them" });
    return { doc: docOf(repo), adp };
  }
  const input = (roleTitle: string, company = "ADP"): ImportInput => {
    const r = parseImportJson(
      JSON.stringify({
        schemaVersion: 1,
        kind: ADDITIONS_KIND,
        opportunities: [
          {
            company,
            roleTitle,
            stageId: STAGE_IDS.applied,
            notes: "From the import",
            events: [{ type: "email", date: "2026-12-09T10:00:00-05:00", summary: "Recruiter followed up" }],
          },
        ],
      }),
    );
    if (!r.ok || r.kind !== "additions") throw new Error("bad input");
    return r;
  };

  it("reports one possible duplicate and adds to the existing card by default", () => {
    const { doc, adp } = base();
    const plan = planMerge(doc, input("Senior Product Manager"), { now: NOW });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.summary.possibleMatches).toEqual([
      { index: 0, incoming: "ADP: Senior Product Manager", existingId: adp.id, existingLabel: "ADP: Senior Product Manager, HR Tech (contract via Optomi)", choice: "existing" },
    ]);
    expect(plan.summary.newOpportunities).toEqual([]);
    expect(plan.summary.updatedOpportunities).toHaveLength(1);
    expect(plan.doc.opportunities).toHaveLength(1);
    const kept = plan.doc.opportunities[0];
    expect(kept.stageId).toBe(STAGE_IDS.interviewing); // never changes stage
    expect(kept.roleTitle).toBe(adp.roleTitle);
    expect(kept.notes).toBe("From the import"); // blank field filled
    expect(plan.doc.events.filter((e) => e.opportunityId === adp.id)).toHaveLength(1);
  });

  it("creates a separate card when the person chooses Create New Card", () => {
    const { doc } = base();
    const plan = planMerge(doc, input("Senior Product Manager"), { now: NOW, resolutions: { 0: "new" } });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.summary.possibleMatches[0].choice).toBe("new");
    expect(plan.summary.newOpportunities).toEqual(["ADP: Senior Product Manager"]);
    expect(plan.summary.updatedOpportunities).toEqual([]);
    expect(plan.doc.opportunities).toHaveLength(2);
  });

  it("does not offer a possible duplicate for another company or an unrelated title", () => {
    const { doc } = base();
    for (const [title, company] of [["Senior Product Manager", "Paychex"], ["Payroll Specialist", "ADP"]] as const) {
      const plan = planMerge(doc, input(title, company), { now: NOW });
      if (!plan.ok) throw new Error(plan.error);
      expect(plan.summary.possibleMatches).toEqual([]);
      expect(plan.summary.newOpportunities).toHaveLength(1);
    }
  });

  it("leaves exact matches as they were", () => {
    const { doc, adp } = base();
    const plan = planMerge(doc, input(adp.roleTitle), { now: NOW });
    if (!plan.ok) throw new Error(plan.error);
    expect(plan.summary.possibleMatches).toEqual([]);
    expect(plan.summary.updatedOpportunities).toHaveLength(1);
  });

  it("the repository applies the choice", () => {
    const { doc } = base();
    const repo = repoWith(doc);
    repo.mergeImport(input("Senior Product Manager"), { 0: "existing" });
    expect(docOf(repo).opportunities).toHaveLength(1);
    repo.mergeImport(input("Senior Product Manager"), { 0: "new" });
    expect(docOf(repo).opportunities).toHaveLength(2);
  });
});

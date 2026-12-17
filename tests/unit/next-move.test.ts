import { describe, expect, it } from "vitest";
import { buildAiPrompt } from "@/lib/ai-prompt";
import { runAudit } from "@/lib/ai/audit";
import { WRITE_INPUTS, describeOp, editFields } from "@/lib/ai/tools/write";
import { computeToday, defaultBallForEvent, defaultNextMoveForStage, nextMoveAfterMove } from "@/lib/derive";
import { precheck } from "@/lib/precheck";
import { DEFAULT_STAGES, NEXT_MOVE_LABELS, STAGE_IDS, parseDocumentJson, type C3Document } from "@/lib/schema";
import { buildSeed } from "@/lib/seed";
import { Repository, createEmptyDocument } from "@/lib/store/repository";
import { createMemoryDocumentStore } from "@/lib/store/storage";

const now = new Date("2026-12-10T12:00:00-05:00");
const NOW = now.toISOString();

function repoWith(doc: C3Document = createEmptyDocument(NOW)) {
  return new Repository(createMemoryDocumentStore(JSON.stringify(doc)));
}
function docOf(repo: Repository): C3Document {
  const s = repo.getState();
  if (s.status !== "ready") throw new Error("not ready");
  return s.doc;
}
const stage = (id: string) => DEFAULT_STAGES.find((s) => s.id === id)!;

describe("Next Move rules on stage changes", () => {
  it("is a pure rule: Closed group sets none, leaving Closed for Prospecting or Active sets me, Placed keeps the value", () => {
    expect(nextMoveAfterMove("them", stage(STAGE_IDS.interviewing), stage(STAGE_IDS.rejected))).toBe("none");
    expect(nextMoveAfterMove("me", stage(STAGE_IDS.rejected), stage(STAGE_IDS.closed))).toBe("none");
    expect(nextMoveAfterMove("none", stage(STAGE_IDS.rejected), stage(STAGE_IDS.interviewing))).toBe("me");
    expect(nextMoveAfterMove("none", stage(STAGE_IDS.closed), stage(STAGE_IDS.watching))).toBe("me");
    expect(nextMoveAfterMove("none", stage(STAGE_IDS.closed), stage(STAGE_IDS.onboarding))).toBe("none");
    expect(nextMoveAfterMove("them", stage(STAGE_IDS.offer), stage(STAGE_IDS.offerAccepted))).toBe("them");
    expect(nextMoveAfterMove("them", stage(STAGE_IDS.applied), stage(STAGE_IDS.screening))).toBe("them");
  });

  it("moveOpportunity applies it and reports the automatic change", () => {
    const repo = repoWith();
    const opp = repo.createOpportunity({ company: "Acme", roleTitle: "PM", ballInCourt: "them" });
    const rejected = repo.moveOpportunity(opp.id, STAGE_IDS.rejected);
    expect(rejected.opportunity.ballInCourt).toBe("none");
    expect(rejected.nextMoveSetTo).toBe("none");

    const closed = repo.moveOpportunity(opp.id, STAGE_IDS.closed, "Ghosted");
    expect(closed.opportunity.ballInCourt).toBe("none");
    expect(closed.nextMoveSetTo).toBeUndefined(); // already none, nothing to announce

    const back = repo.moveOpportunity(opp.id, STAGE_IDS.interviewing);
    expect(back.opportunity.ballInCourt).toBe("me");
    expect(back.nextMoveSetTo).toBe("me");
  });

  it("can still be changed by hand after a move, and a reload keeps that choice", () => {
    const store = createMemoryDocumentStore(JSON.stringify(createEmptyDocument(NOW)));
    const repo = new Repository(store);
    const a = repo.createOpportunity({ company: "Acme", roleTitle: "PM" });
    const b = repo.createOpportunity({ company: "Beta", roleTitle: "PM" });
    repo.moveOpportunity(a.id, STAGE_IDS.rejected);
    repo.moveOpportunity(b.id, STAGE_IDS.rejected);
    repo.updateOpportunity(b.id, { ballInCourt: "them" });
    const reloaded = docOf(new Repository(store));
    expect(reloaded.opportunities.find((o) => o.id === b.id)?.ballInCourt).toBe("them");
  });

  it("defaults new cards by stage and rejection events to none", () => {
    const doc = createEmptyDocument(NOW);
    expect(defaultNextMoveForStage(doc, STAGE_IDS.applied)).toBe("them");
    expect(defaultNextMoveForStage(doc, STAGE_IDS.screening)).toBe("me");
    expect(defaultNextMoveForStage(doc, STAGE_IDS.rejected)).toBe("none");
    expect(defaultNextMoveForStage(doc, STAGE_IDS.closed)).toBe("none");
    expect(defaultBallForEvent("rejection")).toBe("none");
    const repo = repoWith(doc);
    expect(repo.createOpportunity({ company: "A", roleTitle: "B", stageId: STAGE_IDS.rejected }).ballInCourt).toBe("none");
    expect(repo.createOpportunity({ company: "A", roleTitle: "C" }).ballInCourt).toBe("them");
  });
});

describe("Next Move migration on load", () => {
  /** A document saved before "none" existed: closed cards still say "them" or "me". */
  function legacyDoc(): C3Document {
    const repo = repoWith();
    const r = repo.createOpportunity({ company: "Rejecto", roleTitle: "PM", stageId: STAGE_IDS.rejected, ballInCourt: "them" });
    repo.createOpportunity({ company: "Closey", roleTitle: "PM", stageId: STAGE_IDS.closed, closedReason: "Withdrew", ballInCourt: "me" });
    repo.createOpportunity({ company: "Open", roleTitle: "PM", stageId: STAGE_IDS.applied, ballInCourt: "them" });
    repo.createOpportunity({ company: "Placed", roleTitle: "PM", stageId: STAGE_IDS.onboarding, ballInCourt: "me" });
    const doc = docOf(repo);
    // Force the stored values to the old shape (createOpportunity would not keep "them" on a closed card by default).
    expect(doc.opportunities.find((o) => o.id === r.id)?.ballInCourt).toBe("them");
    return doc;
  }

  it("sets closed cards to none and leaves everything else alone", () => {
    const parsed = parseDocumentJson(JSON.stringify(legacyDoc()));
    if (!parsed.ok) throw new Error(parsed.error);
    const by = (c: string) => parsed.doc.opportunities.find((o) => o.company === c)?.ballInCourt;
    expect(by("Rejecto")).toBe("none");
    expect(by("Closey")).toBe("none");
    expect(by("Open")).toBe("them");
    expect(by("Placed")).toBe("me");
  });

  it("is idempotent: a second load changes nothing", () => {
    const store = createMemoryDocumentStore(JSON.stringify(legacyDoc()));
    const first = docOf(new Repository(store));
    const again = parseDocumentJson(JSON.stringify(first));
    if (!again.ok) throw new Error(again.error);
    expect(again.doc).toEqual(first);
  });
});

describe("Today and audits ignore No Action Needed", () => {
  function fixture(): C3Document {
    const repo = repoWith();
    repo.createOpportunity({ company: "Mine", roleTitle: "PM", stageId: STAGE_IDS.screening, ballInCourt: "me" });
    repo.createOpportunity({ company: "Theirs", roleTitle: "PM", stageId: STAGE_IDS.screening, ballInCourt: "them" });
    // Open cards set to none by hand, with no next action and long quiet.
    repo.createOpportunity({ company: "Nothing", roleTitle: "PM", stageId: STAGE_IDS.screening, ballInCourt: "none" });
    repo.createOpportunity({ company: "Done", roleTitle: "PM", stageId: STAGE_IDS.rejected });
    const doc = docOf(repo);
    return { ...doc, opportunities: doc.opportunities.map((o) => ({ ...o, updatedAt: "2026-11-01T10:00:00Z" })) };
  }

  it("never lists none in Your Move or Going Quiet", () => {
    const today = computeToday(fixture(), now);
    expect(today.yourMove.map((o) => o.company)).toEqual(["Mine"]);
    expect(today.goingQuiet.map((o) => o.company)).toEqual(["Theirs"]);
  });

  it("never flags none as stale or missing a next action", () => {
    const issues = runAudit(fixture(), now);
    const companies = (rule: string) => issues.filter((i) => i.rule === rule).map((i) => i.title.split(":")[0]);
    expect(companies("no-next-action")).toEqual(["Mine"]);
    expect(companies("stale")).toEqual(["Theirs"]);
    // Other rules (like a missing resume) still apply to an open card; closed cards are never audited.
    expect(issues.some((i) => i.title.startsWith("Done"))).toBe(false);
  });

  it("pre-check treats none like them", () => {
    const doc = fixture();
    const withAction = (ball: "me" | "them" | "none") => ({ ...doc.opportunities[0], ballInCourt: ball, nextAction: "Send note" });
    const has = (ball: "me" | "them" | "none") => precheck(doc, withAction(ball), STAGE_IDS.rejected, now).some((w) => w.id === "your-move");
    expect(has("me")).toBe(true);
    expect(has("them")).toBe(false);
    expect(has("none")).toBe(false);
  });
});

describe("Ask C3 and the AI import prompt", () => {
  it("approval cards use the Next Move labels, including automatic changes on a move", () => {
    const doc = buildSeed(now);
    const open = doc.opportunities.find((o) => o.stageId === STAGE_IDS.screening && o.ballInCourt === "me")!;
    const set = describeOp(doc, { kind: "set_ball_in_court", opportunityId: open.id, ballInCourt: "none" });
    expect(set.changes).toEqual([{ field: "Next Move", before: "Your Move", after: "No Action Needed" }]);
    const move = describeOp(doc, { kind: "move_stage", opportunityId: open.id, stageId: STAGE_IDS.rejected });
    expect(move.changes).toContainEqual({ field: "Next Move", before: "Your Move", after: "No Action Needed" });
    const field = editFields(doc, { kind: "set_ball_in_court", opportunityId: open.id, ballInCourt: "me" })[0];
    expect(field).toMatchObject({ label: "Next Move" });
    expect((field as { options: { label: string }[] }).options.map((o) => o.label)).toEqual(Object.values(NEXT_MOVE_LABELS));
    expect(WRITE_INPUTS.set_ball_in_court.safeParse({ opportunityId: open.id, ballInCourt: "none" }).success).toBe(true);
  });

  it("the import prompt lists all three values", () => {
    const prompt = buildAiPrompt(createEmptyDocument(NOW), now);
    expect(prompt).toContain("ballInCourt (Next Move): me, them, none");
    expect(prompt).toContain('"none" (No Action Needed)');
    expect(prompt).not.toMatch(/ball in court/i);
  });
});

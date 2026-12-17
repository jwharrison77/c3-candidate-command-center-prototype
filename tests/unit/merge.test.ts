import { format } from "date-fns";
import { describe, expect, it } from "vitest";
import { localInputToIsoWithOffset } from "@/lib/derive";
import { buildAiPrompt, buildExample } from "@/lib/ai-prompt";
import { ADDITIONS_KIND, parseImportJson, planMerge, type ImportInput } from "@/lib/merge";
import { buildSeed } from "@/lib/seed";
import { STAGE_IDS, type C3Document } from "@/lib/schema";
import { Repository, createEmptyDocument } from "@/lib/store/repository";
import { createMemoryDocumentStore } from "@/lib/store/storage";

const now = new Date("2026-12-05T12:00:00-05:00");
const NOW = now.toISOString();

function parse(data: unknown): ImportInput {
  const r = parseImportJson(JSON.stringify(data));
  if (!r.ok) throw new Error(r.error);
  return r.kind === "backup" ? { kind: "backup", doc: r.doc } : r;
}

function plan(doc: C3Document, data: unknown) {
  const p = planMerge(doc, parse(data), { now: NOW });
  if (!p.ok) throw new Error(p.error);
  return p;
}

const additions = (body: Record<string, unknown>) => ({ schemaVersion: 1, kind: ADDITIONS_KIND, ...body });

const hdSupply = additions({
  contacts: [{ ref: "aimee", name: "Aimee Example", company: "HD Example", type: "referrer" }],
  resumeVersions: [{ ref: "r1", name: "PM: HD Example", createdDate: "2026-12-04" }],
  opportunities: [
    {
      company: "HD Example",
      roleTitle: "Product Manager, IT",
      stageId: STAGE_IDS.closed,
      source: "Referral",
      contactRefs: ["aimee"],
      resumeRef: "r1",
      events: [
        { type: "outreach", channel: "LinkedIn", date: "2026-12-04T12:44:00-05:00", summary: "Asked for a referral" },
        { type: "rejection", channel: "LinkedIn", date: "2026-12-04T16:42:00-05:00", summary: "Posting closed" },
      ],
      interviews: [{ round: "Screening", start: "2026-12-08T10:00:00", format: "Phone" }],
    },
  ],
});

describe("parseImportJson", () => {
  it("tells backups from additions and accepts a Markdown code block", () => {
    expect(parseImportJson(JSON.stringify(buildSeed(now)))).toMatchObject({ ok: true, kind: "backup" });
    const fenced = "```json\n" + JSON.stringify(hdSupply) + "\n```";
    expect(parseImportJson(fenced)).toMatchObject({ ok: true, kind: "additions" });
  });

  it("explains what's wrong with bad input", () => {
    expect(parseImportJson("{nope")).toEqual({ ok: false, error: expect.stringMatching(/isn't valid JSON/) });
    const bad = parseImportJson(JSON.stringify(additions({ opportunities: [{ company: "A", stageId: "applied" }] })));
    expect(bad).toEqual({ ok: false, error: expect.stringMatching(/import format \(at opportunities\.0\.roleTitle\)/) });
  });
});

describe("planMerge", () => {
  it("adds opportunities with linked contacts, resumes, events and interviews", () => {
    const base = createEmptyDocument(NOW);
    const { doc, summary } = plan(base, hdSupply);
    expect(summary).toMatchObject({ newOpportunities: ["HD Example: Product Manager, IT"], newEvents: 2, newInterviews: 1, newContacts: 1, newResumes: 1 });
    const opp = doc.opportunities[0];
    expect(opp.contactIds).toEqual([doc.contacts[0].id]);
    expect(opp.resumeVersionId).toBe(doc.resumeVersions[0].id);
    expect(opp.closedReason).toBe("Other");
    // A card imported straight into Closed has nothing pending.
    expect(opp.ballInCourt).toBe("none");
    expect(opp.interviewRounds.map((r) => r.name)).toEqual(base.workspace.settings.defaultRounds);
    expect(doc.events.every((e) => e.opportunityId === opp.id)).toBe(true);
    const interview = doc.interviews[0];
    expect(interview.roundId).toBe(opp.interviewRounds[0].id);
    // An offset-less time gets the viewer's own offset.
    expect(interview.start).toBe(localInputToIsoWithOffset("2026-12-08T10:00"));
    expect(interview.durationMinutes).toBe(60);
  });

  it("is safe to repeat: a second merge finds nothing new", () => {
    const once = plan(createEmptyDocument(NOW), hdSupply).doc;
    const twice = plan(once, hdSupply);
    expect(twice.summary).toMatchObject({ newOpportunities: [], updatedOpportunities: [], unchangedOpportunities: 1, newEvents: 0, newContacts: 0, reusedContacts: 1, reusedResumes: 1 });
    expect(twice.doc.events).toHaveLength(2);
  });

  it("adds only new activity to a matching opportunity and keeps existing details", () => {
    const once = plan(createEmptyDocument(NOW), hdSupply).doc;
    const followUp = additions({
      opportunities: [
        {
          company: " hd example ",
          roleTitle: "PRODUCT MANAGER, IT",
          stageId: STAGE_IDS.applied,
          location: "Atlanta, GA",
          events: [
            { type: "rejection", channel: "LinkedIn", date: "2026-12-04T21:42:00Z", summary: "Posting closed" },
            { type: "note", channel: "LinkedIn", date: "2026-12-04T16:45:00-05:00", summary: "Thanked Aimee" },
          ],
        },
      ],
    });
    const { doc, summary } = plan(once, followUp);
    expect(summary.updatedOpportunities).toEqual([{ label: "HD Example: Product Manager, IT", events: 1, interviews: 0 }]);
    expect(doc.opportunities).toHaveLength(1);
    expect(doc.opportunities[0].stageId).toBe(STAGE_IDS.closed);
    expect(doc.opportunities[0].location).toBe("Atlanta, GA");
    expect(doc.events).toHaveLength(3);
  });

  it("reuses an existing contact by email", () => {
    const seed = buildSeed(now);
    const dana = seed.contacts[0];
    const { doc, summary } = plan(
      seed,
      additions({
        contacts: [{ ref: "d", name: "Dana W.", email: dana.email!.toUpperCase(), type: "recruiter" }],
        opportunities: [{ company: "Newco", roleTitle: "PM", stageId: STAGE_IDS.applied, contactRefs: ["d"] }],
      }),
    );
    expect(summary.reusedContacts).toBe(1);
    expect(doc.contacts).toHaveLength(seed.contacts.length);
    expect(doc.opportunities.at(-1)!.contactIds).toEqual([dana.id]);
  });

  it("merges a full backup into empty data, then into itself without duplicates", () => {
    const seed = buildSeed(now);
    const into = plan(createEmptyDocument(NOW), seed).doc;
    expect(into.opportunities).toHaveLength(seed.opportunities.length);
    expect(into.events).toHaveLength(seed.events.length);
    expect(into.interviews).toHaveLength(seed.interviews.length);
    expect(into.contacts).toHaveLength(seed.contacts.length);
    expect(into.interviews.filter((i) => i.roundId)).toHaveLength(seed.interviews.filter((i) => i.roundId).length);
    const again = plan(seed, seed);
    expect(again.summary.newOpportunities).toEqual([]);
    expect(again.summary.updatedOpportunities).toEqual([]);
    expect(again.doc).toEqual(seed);
  });

  it("rejects unknown stages and dangling refs with a clear message", () => {
    const base = createEmptyDocument(NOW);
    const badStage = planMerge(base, parse(additions({ opportunities: [{ company: "A", roleTitle: "B", stageId: "nope" }] })));
    expect(badStage).toEqual({ ok: false, error: expect.stringMatching(/"A: B" uses the stage "nope"/) });
    const badRef = planMerge(base, parse(additions({ opportunities: [{ company: "A", roleTitle: "B", stageId: "applied", contactRefs: ["x"] }] })));
    expect(badRef).toEqual({ ok: false, error: expect.stringMatching(/links to the contact "x"/) });
  });
});

describe("repository merge", () => {
  it("persists a merge and leaves existing records alone", () => {
    const store = createMemoryDocumentStore(JSON.stringify(buildSeed(now)));
    const repo = new Repository(store);
    const summary = repo.mergeImport(parse(hdSupply));
    expect(summary.newOpportunities).toHaveLength(1);
    const state = new Repository(store).getState();
    expect(state.status === "ready" && state.doc.opportunities).toHaveLength(20);
  });
});

describe("AI prompt", () => {
  const seed = buildSeed(now);
  const prompt = buildAiPrompt(seed, now);

  it("lists stages, tracked opportunities and today's date", () => {
    expect(prompt).toContain(`Today is ${format(now, "EEEE, MMMM d, yyyy")}.`);
    expect(prompt).toContain("- interviewing: Interviewing (active)");
    expect(prompt).toContain(`company: "${seed.opportunities[0].company}", roleTitle: "${seed.opportunities[0].roleTitle}"`);
  });

  it("has an example that imports cleanly, so prompt and format can't drift", () => {
    const block = prompt.match(/```json\n([\s\S]*?)\n```/)![1];
    expect(JSON.parse(block)).toEqual(buildExample(seed, now));
    const { summary } = plan(createEmptyDocument(NOW), JSON.parse(block));
    expect(summary).toMatchObject({ newOpportunities: ["Example Co: Senior Product Manager"], newEvents: 2, newInterviews: 1 });
  });

  it("uses no en or em dashes", () => {
    expect(prompt).not.toMatch(/[–—]/);
  });
});

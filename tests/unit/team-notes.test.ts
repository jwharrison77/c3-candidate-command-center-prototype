import { describe, expect, it } from "vitest";
import { canPersonSee, cantSee, createNote, mentionsOf, noteParts, notesFor, parseMentions, subjectInfo, viewerFor } from "@/lib/team/notes";
import { staff, staffLabel } from "@/lib/team/people";
import { scopeDoc } from "@/lib/team/roles";
import { teamDocSchema } from "@/lib/team/schema";
import { buildTeamSeed } from "@/lib/team/seed";

const NOW = new Date(2026, 11, 6, 12);
const doc = buildTeamSeed(NOW);
const people = staff(doc);
const csrCandidate = doc.candidates.find((c) => c.requisitionId === "req-csr" && c.stage === "applied")!;

describe("mentions", () => {
  it("finds everyone mentioned with @Name, in order, once each", () => {
    expect(parseMentions("@Sam Reyes and @Teresa Quintero, then @Sam Reyes again", people)).toEqual(["Sam Reyes", "Teresa Quintero"]);
    expect(parseMentions("Email sam@example.com, no mention here", people)).toEqual([]);
    expect(parseMentions("@Nobody Known", people)).toEqual([]);
  });

  it("splits a note into text and mentions for display", () => {
    expect(noteParts({ body: "Hi @Sam Reyes, thanks", mentions: ["Sam Reyes"] })).toEqual([{ text: "Hi " }, { text: "@Sam Reyes", mention: "Sam Reyes" }, { text: ", thanks" }]);
  });

  it("lists staff by department, without new hires", () => {
    expect(staffLabel(doc, "Milo Vance")).toBe("Milo Vance (Recruiting)");
    expect(staffLabel(doc, "Elliot Brandt")).toBe("Elliot Brandt (Finance)");
    expect(people.some((p) => p.name === "Marco Ellison")).toBe(false);
  });

  it("creates a note with its mentions read from the text", () => {
    const n = createNote(doc, { subject: { kind: "hire", id: "hire-marco" }, author: "Renata Okafor", body: "  @Noor Haddad can you help?  " }, "n1", "2026-12-06T18:00:00.000Z");
    expect(n).toMatchObject({ body: "@Noor Haddad can you help?", mentions: ["Noor Haddad"], author: "Renata Okafor" });
    expect(n.share).toBeUndefined();
  });
});

describe("who can see what", () => {
  it("maps each person to the view their department gives them", () => {
    expect(viewerFor(doc, "Lena Fairbanks")).toEqual({ role: "hiring-manager", person: "Lena Fairbanks" });
    expect(viewerFor(doc, "Milo Vance")).toEqual({ role: "recruiter", person: "Milo Vance" });
    expect(viewerFor(doc, "Teresa Quintero")).toEqual({ role: "hr-admin" });
    expect(viewerFor(doc, "Sam Reyes")).toEqual({ role: "it" });
    expect(viewerFor(doc, "Elliot Brandt")).toBeNull();
  });

  it("warns about people who couldn't open the record", () => {
    const subject = { kind: "candidate" as const, id: csrCandidate.id };
    expect(canPersonSee(doc, "Lena Fairbanks", subject)).toBe(true); // hiring manager for req-csr
    expect(canPersonSee(doc, "Milo Vance", subject)).toBe(true); // its recruiter
    expect(canPersonSee(doc, "Ava Lindqvist", subject)).toBe(false); // another recruiter
    expect(cantSee(doc, ["Teresa Quintero", "Sam Reyes", "Elliot Brandt"], subject)).toEqual(["Sam Reyes", "Elliot Brandt"]);
    expect(canPersonSee(doc, "Sam Reyes", { kind: "hire", id: "hire-marco" })).toBe(true);
  });

  it("shows each role only the notes on records it can see", () => {
    const it = scopeDoc(doc, { role: "it" });
    expect(it.notes.every((n) => n.subject.kind === "hire")).toBe(true);
    const recruiter = scopeDoc(doc, { role: "recruiter", person: "Ava Lindqvist" });
    expect(recruiter.notes.map((n) => n.author)).toEqual(["Ava Lindqvist"]);
    expect(scopeDoc(doc, { role: "hr-admin" }).notes).toHaveLength(doc.notes.length);
  });
});

describe("seeded conversations", () => {
  it("validates and gives each role something in Mentions for you", () => {
    expect(teamDocSchema.safeParse(doc).success).toBe(true);
    expect(mentionsOf(doc, "Teresa Quintero").map((n) => n.author)).toEqual(["Lena Fairbanks"]);
    expect(mentionsOf(doc, "Sam Reyes").map((n) => n.author)).toEqual(["Renata Okafor"]);
    expect(mentionsOf(doc, "Lena Fairbanks")[0]).toMatchObject({ author: "Milo Vance", share: true });
  });

  it("names and links what a note is about", () => {
    const share = doc.notes.find((n) => n.share)!;
    expect(subjectInfo(doc, share.subject)).toMatchObject({ context: "Candidate for Patient Support Representative", href: "/team/requisition/?id=req-csr" });
    expect(subjectInfo(doc, { kind: "hire", id: "hire-jordan" })).toMatchObject({ name: "Jordan Pike", href: "/team/onboarding/#hire-hire-jordan" });
    expect(notesFor(doc, { kind: "hire", id: "hire-marco" })).toHaveLength(1);
  });
});

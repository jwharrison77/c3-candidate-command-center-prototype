import { afterEach, describe, expect, it, vi } from "vitest";
import { NOT_IN_DOCUMENT, STAGE_IDS, type C3Document } from "@/lib/schema";
import { Repository, createEmptyDocument } from "@/lib/store/repository";
import { createMemoryDocumentStore } from "@/lib/store/storage";
import { AiError, type AiRequest, type AiTransport, type BetaMessage } from "@/lib/ai/client";
import { checkBenefits, debriefInterview, explainBenefits, explainOfferChange, numbersIn, ungroundedNumbers } from "@/lib/ai/assist";
import { DEMO_BENEFITS_TEXT, demoTransport } from "@/lib/ai/demo-fixtures";
import { benefitsToolSchema } from "@/lib/ai/tools";
import { applyOps, describeOp } from "@/lib/ai/tools/write";
import { compDiff } from "@/lib/offers";

const now = new Date("2026-12-08T10:00:00-05:00");

let n = 0;
const reply = (name: string, input: unknown) =>
  ({
    id: `m${++n}`,
    type: "message",
    role: "assistant",
    model: "test",
    content: [{ type: "tool_use", id: `t${n}`, name, input }],
    stop_reason: "tool_use",
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  }) as unknown as BetaMessage;

function scripted(name: string, input: unknown): AiTransport & { requests: AiRequest[] } {
  const requests: AiRequest[] = [];
  return {
    kind: "test",
    requests,
    async send(req) {
      requests.push(structuredClone(req));
      return reply(name, input);
    },
  };
}

const rows = compDiff({ rateType: "salary", baseMin: 144000, bonus: "10%" }, { rateType: "salary", baseMin: 150000, bonus: "15%" });

function fixture() {
  const repo = new Repository(createMemoryDocumentStore(JSON.stringify(createEmptyDocument(now.toISOString()))));
  const opp = repo.createOpportunity({ company: "Testco", roleTitle: "PM", stageId: STAGE_IDS.interviewing });
  const iv = repo.scheduleInterview({
    opportunityId: opp.id,
    start: "2026-12-07T14:00:00-05:00",
    durationMinutes: 45,
    format: "Zoom",
    interviewers: ["Ana Ruiz", "Ben Cole"],
  });
  const doc = () => {
    const s = repo.getState();
    if (s.status !== "ready") throw new Error();
    return s.doc as C3Document;
  };
  return { repo, opp, iv, doc };
}

afterEach(() => vi.unstubAllGlobals());

describe("grounding", () => {
  it("reads numbers as values and ignores plan names", () => {
    expect(numbersIn("$6,000 and 6k and 4.2% in a 401(k)")).toEqual([6000, 6000, 4.2]);
    expect(ungroundedNumbers("Base rose $6,000 to $150,000", JSON.stringify(rows))).toEqual([]);
    expect(ungroundedNumbers("Base rose 5%", JSON.stringify(rows))).toEqual([5]);
  });
});

describe("explain_offer_change", () => {
  it("sends only the diff and returns the summary", async () => {
    const t = scripted("explain_offer_change", { summary: "Base Minimum went from $144,000 to $150,000, up $6,000. Bonus changed from 10% to 15%." });
    expect(await explainOfferChange({ rows, transport: t })).toMatch(/\$150,000/);
    const sent = JSON.stringify(t.requests[0].messages);
    expect(sent).toContain("Base Minimum");
    expect(sent).not.toMatch(/Testco|opportunity/i);
    expect(t.requests[0].tools.map((x) => x.name)).toEqual(["explain_offer_change"]);
  });

  it("rejects a summary with a number that isn't in the diff", async () => {
    const t = scripted("explain_offer_change", { summary: "Your pay rose about 5%, roughly $500 a month." });
    const err = await explainOfferChange({ rows, transport: t }).then(
      () => null,
      (e) => e as AiError,
    );
    expect(err?.kind).toBe("malformed");
  });
});

describe("benefits_explainer", () => {
  it("shows Not in your document for a missing out-of-pocket maximum", async () => {
    const r = await explainBenefits({ text: DEMO_BENEFITS_TEXT, transport: demoTransport() });
    const hsa = r.comparison.rows.find((x) => x.plan === "Bluepine HSA Plan")!;
    expect(hsa.values[r.comparison.fields.indexOf("Out-of-Pocket Maximum")]).toBe(NOT_IN_DOCUMENT);
  });

  it("rejects invented numbers and fills blanks", () => {
    const base = {
      plans: [{ name: "PPO", plainLanguage: "Deductible $750." }],
      comparison: { fields: ["Deductible", "Out-of-Pocket Maximum"], rows: [{ plan: "PPO", values: ["$750", ""] }] },
      questionsForHr: [],
      terms: [],
    };
    const text = "PPO: deductible $750.";
    expect(benefitsToolSchema.safeParse(base).success).toBe(true);
    const ok = checkBenefits(base, text);
    expect(ok.ok && ok.value.comparison.rows[0].values[1]).toBe(NOT_IN_DOCUMENT);
    const invented = { ...base, comparison: { ...base.comparison, rows: [{ plan: "PPO", values: ["$750", "$5,000"] }] } };
    expect(checkBenefits(invented, text)).toEqual({ ok: false, numbers: [5000] });
  });

  it("saves through an approval op, and only on Apply", () => {
    const { repo, opp, doc } = fixture();
    const explanation = { plans: [{ name: "PPO", plainLanguage: "x" }], comparison: { fields: [], rows: [] }, questionsForHr: ["q"], terms: [] };
    const op = { kind: "save_benefits" as const, opportunityId: opp.id, explanation };
    expect(describeOp(doc(), op).changes[0]).toMatchObject({ before: "None", after: "PPO; 1 questions for HR" });
    expect(doc().opportunities[0].benefits).toBeUndefined();
    applyOps(repo, [op]);
    expect(doc().opportunities[0].benefits?.plans[0].name).toBe("PPO");
  });
});

describe("interview_debrief", () => {
  it("drafts a note per named interviewer and proposes a next action without applying it", async () => {
    const { repo, iv, doc } = fixture();
    const t = scripted("interview_debrief", {
      summary: "Went well.",
      strongMoments: ["Story"],
      gaps: ["Metrics"],
      followUps: [{ action: "Send the case study", due: "2026-12-09" }, { action: "Ask about the team" }],
      thankYouNotes: [
        { interviewer: "ana ruiz", note: "Thanks Ana" },
        { interviewer: "Ben Cole", note: "Thanks Ben" },
        { interviewer: "Someone Else", note: "Not on the interview" },
      ],
    });
    const r = await debriefInterview({
      doc: doc(),
      interview: iv,
      notes: "Talked about launches. SSN-free notes.",
      rating: 4,
      now,
      hideComp: true,
      transport: t,
    });
    expect(r.thankYouNotes.map((x) => x.interviewer)).toEqual(["Ana Ruiz", "Ben Cole"]);
    expect(r.ops).toEqual([{ kind: "set_next_action", opportunityId: iv.opportunityId, nextAction: "Send the case study", due: "2026-12-09" }]);
    expect(doc().opportunities[0].nextAction).toBeUndefined();
    applyOps(repo, r.ops);
    expect(doc().opportunities[0].nextAction).toBe("Send the case study");
  });
});

describe("demo mode", () => {
  it("runs every new AI feature with no network calls", async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("network used")));
    vi.stubGlobal("fetch", fetchSpy);
    const { iv, doc } = fixture();
    const transport = demoTransport();
    const summary = await explainOfferChange({ rows, transport });
    expect(ungroundedNumbers(summary, JSON.stringify(rows))).toEqual([]);
    await explainBenefits({ text: DEMO_BENEFITS_TEXT, transport });
    const d = await debriefInterview({ doc: doc(), interview: iv, notes: "Good chat", now, hideComp: false, transport });
    expect(d.thankYouNotes).toHaveLength(2);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

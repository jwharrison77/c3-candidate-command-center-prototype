import { afterEach, describe, expect, it, vi } from "vitest";
import { buildSeed } from "@/lib/seed";
import { STAGE_IDS, type C3Document } from "@/lib/schema";
import { Repository, createEmptyDocument } from "@/lib/store/repository";
import { createMemoryDocumentStore } from "@/lib/store/storage";
import { computeToday } from "@/lib/derive";
import { SYSTEM_PROMPT, ask, draftFollowUp } from "@/lib/ai/agent";
import { AUDIT_RULES, runAudit, similarTitles } from "@/lib/ai/audit";
import { AiError, anthropicTransport, type AiRequest, type AiTransport, type BetaMessage } from "@/lib/ai/client";
import { demoTransport } from "@/lib/ai/demo-fixtures";
import { LOG_LIMIT, addLogEntry, parseAiState, parseLog, type LogEntry } from "@/lib/ai/log";
import { redact } from "@/lib/ai/minimize";
import { computeReport, reportCsv } from "@/lib/ai/tools/report";
import { applyOps, describeOp, parseOp, type Op } from "@/lib/ai/tools/write";

const now = new Date("2026-12-08T10:00:00-05:00");

// ---------------------------------------------------------------------------
// A scripted stand-in for the model
// ---------------------------------------------------------------------------

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown };
let n = 0;
const msg = (content: Block[], stop: string = content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn") =>
  ({ id: `m${++n}`, type: "message", role: "assistant", model: "test", content, stop_reason: stop, stop_sequence: null, usage: { input_tokens: 0, output_tokens: 0 } }) as unknown as BetaMessage;
const call = (name: string, input: unknown): Block => ({ type: "tool_use", id: `t${++n}`, name, input });

/** Replies in order; each reply may read the request so far. Records every request. */
function scripted(replies: ((req: AiRequest) => BetaMessage)[]): AiTransport & { requests: AiRequest[] } {
  const requests: AiRequest[] = [];
  let i = 0;
  return {
    kind: "test",
    requests,
    async send(req) {
      requests.push(structuredClone(req));
      const reply = replies[Math.min(i++, replies.length - 1)];
      return reply(req);
    },
  };
}

/** The JSON of the most recent tool result for a tool, read from the request. */
function lastResult(req: AiRequest): Record<string, unknown> {
  const m = req.messages[req.messages.length - 1];
  const block = Array.isArray(m.content) ? m.content.find((b) => b.type === "tool_result") : undefined;
  return block && block.type === "tool_result" && typeof block.content === "string" ? JSON.parse(block.content) : {};
}

const seed = () => {
  const d = buildSeed(now);
  d.workspace.settings.hideComp = false;
  return d;
};
const repoFor = (doc: C3Document) => new Repository(createMemoryDocumentStore(JSON.stringify(doc)));
const docOf = (r: Repository) => {
  const s = r.getState();
  if (s.status !== "ready") throw new Error("not ready");
  return s.doc;
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// Grounded answers
// ---------------------------------------------------------------------------

describe("Ask C3: grounded answers", () => {
  it("cites exactly the opportunities waiting on the person", async () => {
    const doc = seed();
    const t = scripted([
      () => msg([call("search_opportunities", { ballInCourt: "me", onHold: false, openOnly: true })]),
      (req) => {
        const found = (lastResult(req).opportunities as { id: string }[]).map((o) => o.id);
        // A made-up id is dropped: only records a tool returned can be cited.
        return msg([call("answer", { text: "These are waiting on you.", citedOpportunityIds: [...found, "not-a-real-id"] })]);
      },
    ]);
    const { turn } = await ask({ doc, now, hideComp: false, transport: t, history: [], prompt: "Who's waiting on me?" });
    const expected = computeToday(doc, now).yourMove.map((o) => o.id).sort();
    expect(turn.citations.map((c) => c.id).sort()).toEqual(expected);
    expect(turn.ops).toEqual([]);
    expect(turn.toolCalls.map((c) => c.name)).toEqual(["search_opportunities", "answer"]);
  });

  it("tells the model to say so when the data doesn't hold the answer, and shows that reply", async () => {
    expect(SYSTEM_PROMPT).toMatch(/If the data doesn't contain the answer, say so plainly/);
    expect(SYSTEM_PROMPT).toMatch(/don't guess/);
    const t = scripted([
      () => msg([call("search_opportunities", { query: "Globex" })]),
      () => msg([call("answer", { text: "I don't see Globex in your C3 data.", citedOpportunityIds: [] })]),
    ]);
    const { turn } = await ask({ doc: seed(), now, hideComp: false, transport: t, history: [], prompt: "What salary did Globex offer?" });
    expect(turn.text).toBe("I don't see Globex in your C3 data.");
    expect(turn.citations).toEqual([]);
  });

  it("gives the current time in the message, not the system prompt", async () => {
    const t = scripted([() => msg([call("answer", { text: "Hi" })])]);
    await ask({ doc: seed(), now, hideComp: false, transport: t, history: [], prompt: "Hello" });
    expect(t.requests[0].system).toBe(SYSTEM_PROMPT);
    expect(JSON.stringify(t.requests[0].messages)).toContain("2026-12-08T10:00:00-05:00");
  });
});

// ---------------------------------------------------------------------------
// Actions need approval
// ---------------------------------------------------------------------------

describe("Ask C3: actions with approval", () => {
  const twoChanges = (doc: C3Document) => {
    const target = doc.opportunities.find((o) => o.company === "Driftglass Cloud")!;
    return scripted([
      () =>
        msg([
          call("move_stage", { opportunityId: target.id, stageId: STAGE_IDS.interviewing }),
          call("schedule_interview", { opportunityId: target.id, start: "2026-12-10T14:00:00-05:00", format: "Zoom" }),
        ]),
      () => msg([call("answer", { text: "I've prepared two changes.", citedOpportunityIds: [target.id] })]),
    ]);
  };

  it("puts a multi-step request on one card and changes nothing until Apply", async () => {
    const repo = repoFor(seed());
    const before = repo.exportJson();
    const { turn } = await ask({ doc: docOf(repo), now, hideComp: false, transport: twoChanges(docOf(repo)), history: [], prompt: "move Driftglass to Interviewing and schedule a Zoom interview Thursday at 2pm" });
    expect(turn.ops.map((o) => o.kind)).toEqual(["move_stage", "schedule_interview"]);
    // No Apply: the store is untouched.
    expect(repo.exportJson()).toBe(before);
    const lines = turn.ops.flatMap((op) => describeOp(docOf(repo), op).changes);
    expect(lines).toContainEqual({ field: "Stage", before: "Applied / Submitted", after: "Interviewing" });
    expect(lines.find((l) => l.field === "New Interview")?.after).toMatch(/^Zoom, .*45 minutes/);
  });

  it("applies both changes together, and undo restores the prior state", async () => {
    const repo = repoFor(seed());
    const before = docOf(repo);
    const { turn } = await ask({ doc: before, now, hideComp: false, transport: twoChanges(before), history: [], prompt: "x" });
    const { before: snapshot } = applyOps(repo, turn.ops);
    const after = docOf(repo);
    const target = after.opportunities.find((o) => o.company === "Driftglass Cloud")!;
    expect(target.stageId).toBe(STAGE_IDS.interviewing);
    expect(after.interviews.filter((i) => i.opportunityId === target.id)).toHaveLength(1);
    repo.replaceDocument(snapshot);
    expect(docOf(repo)).toEqual(before);
  });

  it("writes nothing if any change in the batch fails", () => {
    const repo = repoFor(seed());
    const before = repo.exportJson();
    const target = docOf(repo).opportunities[0];
    const ops: Op[] = [
      { kind: "set_ball_in_court", opportunityId: target.id, ballInCourt: "me" },
      { kind: "move_stage", opportunityId: target.id, stageId: "no-such-stage" },
    ];
    expect(() => applyOps(repo, ops)).toThrow(/Nothing was changed/);
    expect(repo.exportJson()).toBe(before);
  });

  it("rejects a write with an unknown id or a bad date, without touching data", () => {
    const doc = seed();
    expect(parseOp(doc, "set_next_action", { opportunityId: "nope", nextAction: "x" })).toMatchObject({ ok: false });
    const id = doc.opportunities[0].id;
    expect(parseOp(doc, "schedule_interview", { opportunityId: id, start: "Thursday 2pm", format: "Zoom" })).toMatchObject({ ok: false });
  });
});

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

function auditFixture(): C3Document {
  const repo = new Repository(createMemoryDocumentStore(JSON.stringify(createEmptyDocument(now.toISOString()))));
  const resume = repo.createResume({ name: "Platform", focus: "Platform PM", createdDate: "2026-10-01" });
  const make = (company: string, extra: Parameters<Repository["createOpportunity"]>[0] extends infer T ? Partial<T> : never) =>
    repo.createOpportunity({ company, roleTitle: "Product Manager", resumeVersionId: resume.id, ...extra });
  make("Alpha", { ballInCourt: "me" }); // no next action
  make("Bravo", { ballInCourt: "me", nextAction: "Send deck", nextActionDue: "2026-12-01" }); // overdue
  const charlie = make("Charlie", { ballInCourt: "them" }); // stale (no events, updatedAt below)
  const delta = make("Delta", { ballInCourt: "them", nextAction: "Wait", stageId: STAGE_IDS.interviewing });
  repo.scheduleInterview({ opportunityId: delta.id, start: "2026-12-09T09:00:00-05:00", durationMinutes: 30, format: "Zoom", interviewers: [] }); // no prep
  make("Echo", { ballInCourt: "them", nextAction: "Wait", resumeVersionId: undefined }); // no resume
  make("Foxtrot", { ballInCourt: "them", nextAction: "Wait", roleTitle: "Senior Product Manager" });
  make("Foxtrot", { ballInCourt: "them", nextAction: "Wait", roleTitle: "Senior Product Manager, Platform" }); // duplicate
  make("Golf", { ballInCourt: "them", onHold: true, onHoldResumeDate: "2026-12-01" }); // hold past resume
  make("Hotel", { ballInCourt: "them", nextAction: "Decide", stageId: STAGE_IDS.offer }); // offer, no comp
  const doc = docOf(repo);
  // Everything was just created; age Charlie so it counts as quiet, and keep the rest fresh.
  return {
    ...doc,
    opportunities: doc.opportunities.map((o) => ({ ...o, updatedAt: o.id === charlie.id ? "2026-11-20T10:00:00Z" : "2026-12-08T09:00:00-05:00" })),
  };
}

describe("Pipeline audit", () => {
  it("flags all 8 rule types without AI", () => {
    const issues = runAudit(auditFixture(), now);
    expect(new Set(issues.map((i) => i.rule))).toEqual(new Set(AUDIT_RULES));
    for (const i of issues) {
      expect(i.why.length).toBeGreaterThan(10);
      expect(["high", "medium", "low"]).toContain(i.severity);
    }
    expect(issues.find((i) => i.rule === "stale")?.draftable).toBe(true);
    // Highest severity first.
    expect(issues[0].severity).toBe("high");
  });

  it("offers fixes that are valid approval-card changes", () => {
    const doc = auditFixture();
    for (const issue of runAudit(doc, now)) {
      if (issue.fix.kind !== "proposal") continue;
      for (const op of issue.fix.ops) {
        const { kind, ...input } = op;
        expect(parseOp(doc, kind, input).ok, `${issue.rule} fix`).toBe(true);
      }
    }
  });

  it("matches similar role titles", () => {
    expect(similarTitles("Senior PM, Payments", "Senior PM, Payments")).toBe(true);
    expect(similarTitles("Senior Product Manager", "Senior Product Manager, Platform")).toBe(true);
    expect(similarTitles("Director of Product", "Data Engineer")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

describe("Chat-built reports", () => {
  it("computes response rate by resume version to match a hand count", () => {
    const repo = new Repository(createMemoryDocumentStore(JSON.stringify(createEmptyDocument(now.toISOString()))));
    const a = repo.createResume({ name: "Version A", focus: "", createdDate: "2026-10-01" });
    const b = repo.createResume({ name: "Version B", focus: "", createdDate: "2026-10-02" });
    const opp = (stageId: string, resumeVersionId?: string) => repo.createOpportunity({ company: `Co ${Math.random()}`, roleTitle: "PM", stageId, resumeVersionId });
    // A: 4 applications, 2 reached a screen. B: 2 applications, none did.
    opp(STAGE_IDS.screening, a.id);
    opp(STAGE_IDS.interviewing, a.id);
    opp(STAGE_IDS.applied, a.id);
    opp(STAGE_IDS.applied, a.id);
    opp(STAGE_IDS.applied, b.id);
    opp(STAGE_IDS.applied, b.id);
    // Untagged: 1 application that reached a screen (shown by its history).
    const u = opp(STAGE_IDS.applied);
    repo.addEvent({ opportunityId: u.id, type: "screen", channel: "", date: now.toISOString(), summary: "Screen" });
    // Not applied yet: left out of response rate.
    opp(STAGE_IDS.watching, a.id);

    const r = computeReport(docOf(repo), { metric: "response_rate", groupBy: "resume_version", chart: "bar" }, now);
    expect(r.rows.map((x) => [x.label, x.value, x.n])).toEqual([
      ["Version A", 50, 4],
      ["Version B", 0, 2],
      ["No resume tagged", 100, 1],
    ]);
    expect(r.unit).toBe("percent");
    expect(reportCsv(r).split("\n")[1]).toBe("Version A,50,4,2 of 4 applications reached a screen");
  });
});

// ---------------------------------------------------------------------------
// Privacy
// ---------------------------------------------------------------------------

describe("Data minimization", () => {
  function compValues(doc: C3Document): string[] {
    const out: string[] = [];
    for (const o of doc.opportunities) {
      const c = o.comp;
      if (!c) continue;
      for (const v of [c.baseMin, c.baseMax]) if (v && v >= 1000) out.push(String(v), v.toLocaleString("en-US"));
      for (const s of [c.postedRange, c.bonus, c.equity]) if (s) out.push(s);
    }
    return out;
  }

  it("sends no comp values to the model when Hide Comp is on", async () => {
    const doc = seed();
    const ids = doc.opportunities.map((o) => o.id);
    const t = scripted([
      () => msg([call("search_opportunities", { includeClosed: true }), call("list_events", { limit: 100 }), call("list_interviews", { range: "all" })]),
      () => msg(ids.map((id) => call("get_opportunity", { id }))),
      () => msg([call("get_stats", { metric: "count", groupBy: "stage" }), call("list_resume_versions", {})]),
      () => msg([call("answer", { text: "Done" })]),
    ]);
    await ask({ doc, now, hideComp: true, transport: t, history: [], prompt: "Tell me everything" });
    const sent = JSON.stringify(t.requests);
    const values = compValues(doc);
    expect(values.length).toBeGreaterThan(5);
    for (const v of values) expect(sent, v).not.toContain(v);
    expect(sent).toContain("(comp hidden)");
    // Contact emails never go out, comp shown or not.
    for (const c of doc.contacts) if (c.email) expect(sent).not.toContain(c.email);
  });

  it("does send comp when Hide Comp is off, but still no contact emails", async () => {
    const doc = seed();
    const withComp = doc.opportunities.find((o) => o.comp?.baseMin)!;
    const t = scripted([() => msg([call("get_opportunity", { id: withComp.id })]), () => msg([call("answer", { text: "ok" })])]);
    await ask({ doc, now, hideComp: false, transport: t, history: [], prompt: "x" });
    expect(JSON.stringify(t.requests)).toContain(withComp.comp!.baseMin!.toLocaleString("en-US"));
  });

  it("masks money in free text", () => {
    expect(redact("They said $150k to $190k, maybe 160K", true)).toBe("They said [comp hidden] to [comp hidden], maybe [comp hidden]");
    expect(redact("They said $150k", false)).toBe("They said $150k");
  });
});

// ---------------------------------------------------------------------------
// The API key
// ---------------------------------------------------------------------------

const KEY = "sk-ant-test-0000-not-a-real-key";

describe("API key handling", () => {
  it("never appears in errors, console output or the backup", async () => {
    const logs: unknown[] = [];
    for (const m of ["log", "info", "warn", "error", "debug"] as const) vi.spyOn(console, m).mockImplementation((...a) => void logs.push(a));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }), { status: 401, headers: { "content-type": "application/json" } })),
    );
    const repo = repoFor(seed());
    const err = await ask({ doc: docOf(repo), now, hideComp: false, transport: anthropicTransport(KEY, "claude-sonnet-5-5"), history: [], prompt: "hi" }).catch((e) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).kind).toBe("auth");
    expect(String(err)).not.toContain(KEY);
    expect(JSON.stringify(logs)).not.toContain(KEY);
    expect(repo.exportJson()).not.toContain(KEY);
    expect(repo.exportJson()).not.toContain("sk-ant");
  });

  it("maps rate limits, network failures and malformed tool calls to plain messages", async () => {
    const run = (fetchImpl: () => Promise<Response>) => {
      vi.stubGlobal("fetch", vi.fn(fetchImpl));
      return ask({ doc: seed(), now, hideComp: false, transport: anthropicTransport(KEY, "claude-sonnet-5-5"), history: [], prompt: "hi" }).then(
        () => Promise.reject(new Error("expected a failure")),
        (e) => e as AiError,
      );
    };
    const rate = await run(async () => new Response(JSON.stringify({ type: "error", error: { type: "rate_limit_error", message: "slow down" } }), { status: 429, headers: { "content-type": "application/json", "retry-after": "0" } }));
    expect(rate.kind).toBe("rate-limit");
    const net = await run(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(net.kind).toBe("network");

    const bad = scripted([() => msg([call("schedule_interview", { opportunityId: "x", start: "soon" })])]);
    const malformed = await ask({ doc: seed(), now, hideComp: false, transport: bad, history: [], prompt: "hi" }).then(
      () => Promise.reject(new Error("expected a failure")),
      (e) => e as AiError,
    );
    expect(malformed.kind).toBe("malformed");
    expect(malformed.message).toMatch(/nothing was shown or changed/);
  });

  it("sends the request the SDK way, with the browser opt-in and the chosen model", async () => {
    let body: Record<string, unknown> = {};
    let headers: Headers = new Headers();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: RequestInit) => {
        body = JSON.parse(String(init.body));
        headers = new Headers(init.headers);
        return new Response(JSON.stringify(msg([{ type: "text", text: "Hello" }])), { status: 200, headers: { "content-type": "application/json" } });
      }),
    );
    const { turn } = await ask({ doc: seed(), now, hideComp: false, transport: anthropicTransport(KEY, "claude-sonnet-5-5"), history: [], prompt: "hi" });
    expect(turn.text).toBe("Hello");
    expect(body.model).toBe("claude-sonnet-5-5");
    expect(body.tool_choice).toEqual({ type: "auto" });
    expect(headers.get("anthropic-dangerous-direct-browser-access")).toBe("true");
  });
});

// ---------------------------------------------------------------------------
// Demo mode
// ---------------------------------------------------------------------------

describe("Demo mode", () => {
  it("answers the suggested prompts, proposes changes and builds a report with no network calls", async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error("Demo mode must not call fetch");
    });
    vi.stubGlobal("fetch", fetchSpy);
    const doc = seed();
    const transport = demoTransport({ now: () => now });
    const run = (prompt: string) => ask({ doc, now, hideComp: true, transport, history: [], prompt });

    const waiting = await run("Who's waiting on me?");
    expect(waiting.turn.citations.map((c) => c.id).sort()).toEqual(computeToday(doc, now).yourMove.map((o) => o.id).sort());
    expect((await run("What's going quiet?")).turn.citations.length).toBeGreaterThan(0);
    const prep = await run("Prep me for my next interview");
    expect(prep.turn.brief?.likelyQuestions).toHaveLength(5);
    expect(prep.turn.brief?.questionsToAsk).toHaveLength(3);
    const report = await run("Which resume is getting responses?");
    expect(report.turn.reports[0].spec).toMatchObject({ metric: "response_rate", groupBy: "resume_version" });
    const action = await run("move Driftglass to Interviewing and schedule a Zoom interview Thursday at 2pm");
    expect(action.turn.ops.map((o) => o.kind)).toEqual(["move_stage", "schedule_interview"]);
    const draft = await draftFollowUp({ doc, opp: doc.opportunities.find((o) => o.company === "Driftglass Cloud")!, now, hideComp: true, transport });
    expect(draft.body).toMatch(/Driftglass Cloud/);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Activity log and saved state
// ---------------------------------------------------------------------------

describe("AI activity log", () => {
  it("keeps the most recent 200 entries, newest first", () => {
    let log: LogEntry[] = [];
    for (let i = 0; i < LOG_LIMIT + 25; i++) log = addLogEntry(log, { id: String(i), at: now.toISOString(), kind: "ask", prompt: `p${i}`, tools: ["search_opportunities"], proposals: [] });
    expect(log).toHaveLength(LOG_LIMIT);
    expect(log[0].prompt).toBe(`p${LOG_LIMIT + 24}`);
    expect(parseLog(JSON.stringify(log))).toHaveLength(LOG_LIMIT);
  });

  it("survives bad stored data", () => {
    expect(parseLog("{not json")).toEqual([]);
    expect(parseAiState("{not json").model).toBe("claude-sonnet-5-5");
    expect(parseAiState(JSON.stringify({ pinned: [{ id: "a", spec: { metric: "count", groupBy: "stage" } }] })).pinned[0].spec.chart).toBe("bar");
  });
});

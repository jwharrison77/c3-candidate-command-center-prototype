import { z } from "zod";
import { addDays } from "date-fns";
import { EVENT_TYPE_LABELS, isStale, resumeStats, stageGroupOf } from "@/lib/derive";
import { BALL_IN_COURT, STAGE_GROUPS, type C3Document } from "@/lib/schema";
import { COMP_HIDDEN_NOTE, oppDetail, oppSummary, redact } from "@/lib/ai/minimize";
import { computeReport, reportSpecSchema } from "@/lib/ai/tools/report";

/**
 * Read-only tools. They run locally against the person's data and return only
 * the fields the answer needs. Each result lists the opportunity ids it drew
 * on, so the app can cite them and explain "Why am I seeing this?".
 */

export const READ_INPUTS = {
  search_opportunities: z.object({
    query: z.string().optional(),
    stageId: z.string().optional(),
    stageGroup: z.enum(STAGE_GROUPS).optional(),
    ballInCourt: z.enum(BALL_IN_COURT).optional(),
    onHold: z.boolean().optional(),
    staleOnly: z.boolean().optional(),
    includeClosed: z.boolean().optional(),
    openOnly: z.boolean().optional(),
    limit: z.number().int().min(1).max(50).optional(),
  }),
  get_opportunity: z.object({ id: z.string().min(1) }),
  list_events: z.object({
    opportunityId: z.string().optional(),
    since: z.string().optional(),
    limit: z.number().int().min(1).max(100).optional(),
  }),
  list_interviews: z.object({
    range: z.enum(["upcoming", "past", "next_7_days", "all"]).default("upcoming"),
    opportunityId: z.string().optional(),
  }),
  list_resume_versions: z.object({}),
  get_stats: reportSpecSchema.omit({ chart: true }),
} as const;

export type ReadToolName = keyof typeof READ_INPUTS;

export function isReadTool(name: string): name is ReadToolName {
  return name in READ_INPUTS;
}

export interface ReadResult {
  /** JSON sent back to the model. */
  content: unknown;
  /** Opportunities this result drew on. */
  recordIds: string[];
}

export function runReadTool(doc: C3Document, name: ReadToolName, rawInput: unknown, now: Date, hideComp: boolean): ReadResult {
  switch (name) {
    case "search_opportunities": {
      const f = READ_INPUTS.search_opportunities.parse(rawInput);
      const q = f.query?.trim().toLowerCase();
      const matches = doc.opportunities.filter((o) => {
        const group = stageGroupOf(doc, o);
        if (!f.includeClosed && !f.stageId && !f.stageGroup && group === "closed") return false;
        if (q && !`${o.company} ${o.roleTitle}`.toLowerCase().includes(q)) return false;
        if (f.stageId && o.stageId !== f.stageId) return false;
        if (f.stageGroup && group !== f.stageGroup) return false;
        if (f.ballInCourt && o.ballInCourt !== f.ballInCourt) return false;
        if (f.onHold !== undefined && o.onHold !== f.onHold) return false;
        if (f.openOnly && group !== "prospecting" && group !== "active") return false;
        if (f.staleOnly && !isStale(doc, o, now)) return false;
        return true;
      });
      const results = matches.slice(0, f.limit ?? 50);
      return {
        content: { total: matches.length, opportunities: results.map((o) => oppSummary(doc, o, now, hideComp)), ...(hideComp ? { note: COMP_HIDDEN_NOTE } : {}) },
        recordIds: results.map((o) => o.id),
      };
    }
    case "get_opportunity": {
      const { id } = READ_INPUTS.get_opportunity.parse(rawInput);
      const o = doc.opportunities.find((x) => x.id === id);
      if (!o) return { content: { error: `No opportunity has id ${id}.` }, recordIds: [] };
      return { content: oppDetail(doc, o, now, hideComp), recordIds: [o.id] };
    }
    case "list_events": {
      const f = READ_INPUTS.list_events.parse(rawInput);
      const since = f.since ? Date.parse(f.since) : Number.NEGATIVE_INFINITY;
      const events = doc.events
        .filter((e) => (!f.opportunityId || e.opportunityId === f.opportunityId) && Date.parse(e.date) >= since)
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date))
        .slice(0, f.limit ?? 50);
      const company = (id: string) => doc.opportunities.find((o) => o.id === id)?.company;
      return {
        content: {
          events: events.map((e) => ({
            opportunityId: e.opportunityId,
            company: company(e.opportunityId),
            type: EVENT_TYPE_LABELS[e.type],
            date: e.date,
            channel: e.channel || undefined,
            // A comp mention is all comp, so with Hide Comp on its summary is left out entirely.
            summary: hideComp && e.type === "comp_mentioned" ? COMP_HIDDEN_NOTE : redact(e.summary, hideComp),
          })),
        },
        recordIds: [...new Set(events.map((e) => e.opportunityId))],
      };
    }
    case "list_interviews": {
      const f = READ_INPUTS.list_interviews.parse(rawInput);
      const t = now.getTime();
      const end = addDays(now, 7).getTime();
      const list = doc.interviews
        .filter((i) => !f.opportunityId || i.opportunityId === f.opportunityId)
        .filter((i) => {
          const s = Date.parse(i.start);
          const finished = s + i.durationMinutes * 60_000 < t;
          if (f.range === "upcoming") return !finished;
          if (f.range === "past") return finished;
          if (f.range === "next_7_days") return !finished && s < end;
          return true;
        })
        .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
      return {
        content: {
          interviews: list.map((i) => {
            const o = doc.opportunities.find((x) => x.id === i.opportunityId);
            return {
              interviewId: i.id,
              opportunityId: i.opportunityId,
              company: o?.company,
              roleTitle: o?.roleTitle,
              round: o?.interviewRounds.find((r) => r.id === i.roundId)?.name,
              start: i.start,
              durationMinutes: i.durationMinutes,
              format: i.format,
              interviewers: i.interviewers,
              prepNotes: redact(i.prepNotes, hideComp) ?? null,
              outcome: i.outcome,
            };
          }),
        },
        recordIds: [...new Set(list.map((i) => i.opportunityId))],
      };
    }
    case "list_resume_versions": {
      return {
        content: {
          resumeVersions: doc.resumeVersions.map((r) => {
            const st = resumeStats(doc, r.id);
            return { id: r.id, name: r.name, focus: r.focus, usedOn: st.used, reachedScreen: st.reached, responseRatePercent: st.rate };
          }),
          note: "Response rate is computed by C3: the share of opportunities using that resume that reached a recruiter screen or further.",
        },
        recordIds: doc.opportunities.filter((o) => o.resumeVersionId).map((o) => o.id),
      };
    }
    case "get_stats": {
      const spec = READ_INPUTS.get_stats.parse(rawInput);
      const r = computeReport(doc, { ...spec, chart: "table" }, now);
      return { content: { title: r.title, rows: r.rows, summary: r.summary, method: r.method }, recordIds: r.recordIds };
    }
  }
}

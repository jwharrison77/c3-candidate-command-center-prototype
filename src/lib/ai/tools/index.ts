import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { READ_INPUTS, type ReadToolName } from "@/lib/ai/tools/read";
import { reportSpecSchema } from "@/lib/ai/tools/report";
import { MODEL_WRITE_TOOLS, WRITE_INPUTS } from "@/lib/ai/tools/write";
import { benefitsExplanationSchema } from "@/lib/schema";

/**
 * Every tool the model can call, in one place. Read tools run locally; write
 * tools only ever become proposals; answer, build_report, prep_brief and
 * draft_message carry structured output. Agency mode can add candidate and
 * requisition ids to these schemas without touching the UI.
 */

export type ToolDef = Anthropic.Beta.Messages.BetaTool;

export const prepBriefSchema = z.object({
  opportunityId: z.string().min(1),
  interviewId: z.string().optional(),
  companySnapshot: z.string().trim().min(1),
  timelineRecap: z.array(z.string().trim().min(1)).min(1).max(10),
  whoYoureMeeting: z.array(z.object({ name: z.string().trim().min(1), role: z.string().optional(), note: z.string().optional() })).max(8),
  likelyQuestions: z.array(z.string().trim().min(1)).length(5),
  questionsToAsk: z.array(z.string().trim().min(1)).length(3),
  openLoops: z.array(z.string().trim().min(1)).max(10),
});
export type PrepBrief = z.output<typeof prepBriefSchema>;

export const answerSchema = z.object({
  text: z.string().trim().min(1),
  citedOpportunityIds: z.array(z.string()).default([]),
});

export const draftSchema = z.object({
  subject: z.string().optional(),
  body: z.string().trim().min(1),
});

/** explain_offer_change: words only. Every number must come from the diff it was given. */
export const offerExplanationSchema = z.object({
  summary: z.string().trim().min(1).max(900),
});

/** benefits_explainer: the structured explanation, without the saved date. */
export const benefitsToolSchema = benefitsExplanationSchema.omit({ savedAt: true });
export type BenefitsToolResult = z.output<typeof benefitsToolSchema>;

/** interview_debrief: a summary of the person's own notes, plus drafts to copy. */
export const debriefToolSchema = z.object({
  summary: z.string().trim().min(1),
  strongMoments: z.array(z.string().trim().min(1)).max(8),
  gaps: z.array(z.string().trim().min(1)).max(8),
  followUps: z.array(z.object({ action: z.string().trim().min(1), due: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() })).max(6),
  thankYouNotes: z.array(z.object({ interviewer: z.string().trim().min(1), note: z.string().trim().min(1) })).max(10),
});
export type DebriefToolResult = z.output<typeof debriefToolSchema>;

const DESCRIPTIONS: Record<string, string> = {
  search_opportunities:
    "Find the person's tracked opportunities (job applications). Filters combine. ballInCourt is the Next Move field: 'me' (Your Move) means the person owes the next step; 'them' (Waiting on Them) means they're waiting on the employer; 'none' (No Action Needed) means nothing is pending, usually because the opportunity is closed. Today's 'Your Move' list is ballInCourt 'me', onHold false, openOnly true. 'Going quiet' is ballInCourt 'them', onHold false, staleOnly true. Closed opportunities are left out unless includeClosed is true or a stage filter is given.",
  get_opportunity: "Full details for one opportunity: stage, next action, interview rounds, contacts (names and titles only), notes, and comp unless the person has hidden it.",
  list_events: "Activity history (emails, calls, applications, interviews, offers), newest first. Optionally for one opportunity and since an ISO date.",
  list_interviews: "Scheduled interviews with their round, time, format, interviewers and prep notes.",
  list_resume_versions: "The person's resume versions, with how many opportunities used each and the response rate C3 computed.",
  get_stats:
    "Numbers computed by C3 from the person's data, grouped one way. Use this for any count, rate or average; never calculate numbers yourself. metric: count, response_rate (share of applications that reached a recruiter screen), or avg_days_in_stage (average days since added, by current group).",
  move_stage: "Propose moving an opportunity to another stage. Nothing changes until the person approves. Closing needs a closedReason.",
  log_event: "Propose logging an activity (email, call, interview, offer, note and so on). Nothing changes until the person approves.",
  schedule_interview:
    "Propose scheduling an interview. start is an ISO date-time with the person's timezone offset, worked out from the current time given in the message. Nothing changes until the person approves.",
  set_next_action: "Propose setting an opportunity's next action and optional due date (YYYY-MM-DD). Nothing changes until the person approves.",
  set_ball_in_court:
    "Propose changing the Next Move (ballInCourt): 'me' (Your Move), 'them' (Waiting on Them) or 'none' (No Action Needed: nothing pending, usually closed). Moving to a Closed stage sets 'none' automatically, so don't propose it separately. Nothing changes until the person approves.",
  toggle_on_hold: "Propose pausing or resuming an opportunity, with an optional resume date (YYYY-MM-DD). Nothing changes until the person approves.",
  create_opportunity: "Propose adding a new opportunity. Nothing changes until the person approves.",
  build_report:
    "Show the person a chart and table. C3 computes every number from their data; you only choose the spec. Use for questions like 'which resume is getting responses' or 'how many applications by source'.",
  prep_brief:
    "Give the person an interview prep brief. Use only facts from the tool results (their own notes, timeline and contacts) for the snapshot, recap, people and open loops. Exactly 5 likely questions for this round and exactly 3 questions to ask. Open loops are things where the Next Move is the person's (ballInCourt 'me').",
  answer:
    "Give the person your final answer. Always finish with this tool. citedOpportunityIds lists the ids of the opportunities your answer relies on, taken from tool results. Plain sentences; short lists start lines with '- '.",
  draft_message: "Return a short follow-up message draft. The person edits and sends it themselves.",
  explain_offer_change:
    "Explain what changed in a job offer in 2 to 3 plain sentences. Use only the before, after and difference values in the diff you were given; never calculate or invent a number.",
  benefits_explainer:
    "Explain the pasted benefits summary. plans: each plan in plain language. comparison: fields are only the things the text actually states (for example premium, deductible, out-of-pocket maximum, coinsurance, employer 401(k) match); one row per plan, values in field order, copied from the text; when a plan's value isn't in the text, use exactly 'Not in your document'. questionsForHr: what to ask HR about gaps. terms: explain deductible, coinsurance, out-of-pocket maximum and vesting, plus any other term the text uses.",
  interview_debrief:
    "Turn the person's rough interview notes into a debrief: a short summary, strong moments, gaps to address, follow-up items (each a short next action, optional due date YYYY-MM-DD), and a short, warm thank-you note for each interviewer named on the interview. Use only what the notes say.",
};

function schemaFor(schema: z.ZodType): ToolDef["input_schema"] {
  const json = z.toJSONSchema(schema, { io: "input" }) as Record<string, unknown>;
  delete json.$schema;
  return json as ToolDef["input_schema"];
}

function def(name: string, schema: z.ZodType): ToolDef {
  return { name, description: DESCRIPTIONS[name], input_schema: schemaFor(schema) };
}

/** The tools offered to Ask C3, in a fixed order so the prompt prefix stays cacheable. */
export function askTools(): ToolDef[] {
  return [
    ...(Object.keys(READ_INPUTS) as ReadToolName[]).map((n) => def(n, READ_INPUTS[n])),
    ...MODEL_WRITE_TOOLS.map((n) => def(n, WRITE_INPUTS[n])),
    def("build_report", reportSpecSchema),
    def("prep_brief", prepBriefSchema),
    def("answer", answerSchema),
  ];
}

export function draftTools(): ToolDef[] {
  return [def("draft_message", draftSchema)];
}

export const offerTools = (): ToolDef[] => [def("explain_offer_change", offerExplanationSchema)];
export const benefitsTools = (): ToolDef[] => [def("benefits_explainer", benefitsToolSchema)];
export const debriefTools = (): ToolDef[] => [def("interview_debrief", debriefToolSchema)];

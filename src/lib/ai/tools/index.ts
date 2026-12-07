import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import { READ_INPUTS, type ReadToolName } from "@/lib/ai/tools/read";
import { reportSpecSchema } from "@/lib/ai/tools/report";
import { MODEL_WRITE_TOOLS, WRITE_INPUTS } from "@/lib/ai/tools/write";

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

const DESCRIPTIONS: Record<string, string> = {
  search_opportunities:
    "Find the person's tracked opportunities (job applications). Filters combine. ballInCourt 'me' means the person owes the next step; 'them' means they're waiting on the employer. Today's 'Your Move' list is ballInCourt 'me', onHold false, openOnly true. 'Going quiet' is ballInCourt 'them', onHold false, staleOnly true. Closed opportunities are left out unless includeClosed is true or a stage filter is given.",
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
  set_ball_in_court: "Propose changing whose move it is. Nothing changes until the person approves.",
  toggle_on_hold: "Propose pausing or resuming an opportunity, with an optional resume date (YYYY-MM-DD). Nothing changes until the person approves.",
  create_opportunity: "Propose adding a new opportunity. Nothing changes until the person approves.",
  build_report:
    "Show the person a chart and table. C3 computes every number from their data; you only choose the spec. Use for questions like 'which resume is getting responses' or 'how many applications by source'.",
  prep_brief:
    "Give the person an interview prep brief. Use only facts from the tool results (their own notes, timeline and contacts) for the snapshot, recap, people and open loops. Exactly 5 likely questions for this round and exactly 3 questions to ask. Open loops are things where the ball is in the person's court.",
  answer:
    "Give the person your final answer. Always finish with this tool. citedOpportunityIds lists the ids of the opportunities your answer relies on, taken from tool results. Plain sentences; short lists start lines with '- '.",
  draft_message: "Return a short follow-up message draft. The person edits and sends it themselves.",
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

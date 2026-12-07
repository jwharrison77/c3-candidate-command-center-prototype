import { addDays, format, nextDay, setHours, setMinutes, startOfDay, type Day } from "date-fns";
import type { AiTransport, BetaMessage, BetaMessageParam } from "@/lib/ai/client";
import { NOT_IN_DOCUMENT } from "@/lib/schema";

/**
 * Demo mode's stand-in for the model: canned, fictional replies with no
 * network calls, so Ask C3 can be shown without a key. It still goes through
 * the real tool loop, so the answers, citations, approval cards and reports
 * come from the demo data exactly as they would with a real model.
 */

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: Record<string, unknown> };

let seq = 0;
const toolCall = (name: string, input: Record<string, unknown>): Block => ({ type: "tool_use", id: `demo_${++seq}`, name, input });

function message(content: Block[]): BetaMessage {
  return {
    id: `demo_msg_${++seq}`,
    type: "message",
    role: "assistant",
    model: "demo",
    content,
    stop_reason: content.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn",
    stop_sequence: null,
    usage: { input_tokens: 0, output_tokens: 0 },
  } as unknown as BetaMessage;
}

type Intent = "waiting" | "quiet" | "prep" | "resume" | "action" | "unknown";

export function intentOf(prompt: string): Intent {
  const p = prompt.toLowerCase();
  if (/\b(move|schedule|put|set)\b.*\b(to|interview|on hold)\b/.test(p)) return "action";
  if (/waiting on me|my move|owe|my court/.test(p)) return "waiting";
  if (/quiet|stale|ghost|haven.t heard/.test(p)) return "quiet";
  if (/\bprep\b|prepare/.test(p)) return "prep";
  if (/resume/.test(p)) return "resume";
  return "unknown";
}

/** The person's prompt in this turn, and the tool results that came back since. */
function readTurn(messages: BetaMessageParam[]) {
  let promptIndex = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user" && (typeof m.content === "string" || (m.content ?? []).some((b) => b.type === "text"))) {
      promptIndex = i;
      break;
    }
  }
  const pm = messages[promptIndex];
  const texts = typeof pm.content === "string" ? [pm.content] : (pm.content ?? []).filter((b) => b.type === "text").map((b) => (b as { text: string }).text);
  const prompt = texts[texts.length - 1] ?? "";
  const names = new Map<string, string>();
  const results: { name: string; data: Record<string, unknown> }[] = [];
  let rounds = 0;
  for (const m of messages.slice(promptIndex + 1)) {
    if (typeof m.content === "string" || !m.content) continue;
    if (m.role === "assistant") {
      rounds++;
      for (const b of m.content) if (b.type === "tool_use") names.set(b.id, b.name);
    } else {
      for (const b of m.content) {
        if (b.type !== "tool_result") continue;
        const raw = typeof b.content === "string" ? b.content : "";
        try {
          results.push({ name: names.get(b.tool_use_id) ?? "", data: JSON.parse(raw) });
        } catch {
          results.push({ name: names.get(b.tool_use_id) ?? "", data: {} });
        }
      }
    }
  }
  return { prompt, rounds, results };
}

type OppRow = { id: string; company: string; roleTitle: string; nextAction?: string; nextActionDue?: string; daysSinceLastActivity?: number; stageId?: string };

const list = (rows: string[]) => rows.map((r) => `- ${r}`).join("\n");
const answer = (text: string, ids: string[] = []) => message([toolCall("answer", { text, citedOpportunityIds: ids })]);

const WEEKDAYS: Record<string, Day> = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };

function proposedStart(prompt: string, now: Date): Date {
  const p = prompt.toLowerCase();
  const dayName = Object.keys(WEEKDAYS).find((d) => p.includes(d)) ?? "thursday";
  const base = p.includes("tomorrow") ? addDays(startOfDay(now), 1) : nextDay(startOfDay(now), WEEKDAYS[dayName]);
  const m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)/.exec(p);
  let h = m ? Number(m[1]) % 12 : 2;
  if (!m || m[3] === "pm") h += 12;
  return setMinutes(setHours(base, h), m?.[2] ? Number(m[2]) : 0);
}

/** A fictional benefits summary for trying the explainer in demo mode. The HSA plan leaves out its out-of-pocket maximum on purpose. */
export const DEMO_BENEFITS_TEXT = `Northwind Outfitters benefits summary (fictional)
Bluepine PPO: employee premium $96 per paycheck. Deductible $750. Coinsurance 20%. Out-of-pocket maximum $3,500.
Bluepine HSA Plan: employee premium $38 per paycheck. Deductible $2,000. Coinsurance 10%.
401(k): the company matches 100% of the first 4% you contribute. The match vests over 3 years.`;

const DEMO_BENEFITS = {
  plans: [
    { name: "Bluepine PPO", plainLanguage: "Costs more each paycheck ($96) but you pay less before coverage starts: a $750 deductible, then 20% of costs, capped at $3,500 a year." },
    { name: "Bluepine HSA Plan", plainLanguage: "Costs less each paycheck ($38) but has a higher $2,000 deductible, then 10% of costs. The summary doesn't say what the yearly cap is." },
    { name: "401(k) match", plainLanguage: "If you put in 4% of your pay, the company adds the same amount (100% of the first 4%). That money becomes fully yours after 3 years." },
  ],
  comparison: {
    fields: ["Premium per Paycheck", "Deductible", "Coinsurance", "Out-of-Pocket Maximum"],
    rows: [
      { plan: "Bluepine PPO", values: ["$96", "$750", "20%", "$3,500"] },
      { plan: "Bluepine HSA Plan", values: ["$38", "$2,000", "10%", NOT_IN_DOCUMENT] },
    ],
  },
  questionsForHr: [
    "What is the out-of-pocket maximum for the Bluepine HSA Plan?",
    "Does the company put money into the HSA, and if so, how much?",
    "How many paychecks are there in a year?",
    "If I leave before the match vests, how much of it do I keep?",
  ],
  terms: [
    { term: "Deductible", meaning: "What you pay for covered care each year before the plan starts sharing costs." },
    { term: "Coinsurance", meaning: "Your share of a bill after the deductible, as a percentage. The plan pays the rest." },
    { term: "Out-of-pocket maximum", meaning: "The most you'd pay for covered care in a year. After that, the plan pays in full." },
    { term: "Vesting", meaning: "How long you need to stay before the employer's contributions are fully yours to keep." },
  ],
};

function userText(req: { messages: BetaMessageParam[] }): string {
  const m = req.messages[0];
  return typeof m?.content === "string" ? m.content : "";
}

function jsonAfter(text: string, marker: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf(marker) + marker.length).trim());
  } catch {
    return null;
  }
}

export function demoTransport(opts: { now?: () => Date; delayMs?: number } = {}): AiTransport {
  const now = opts.now ?? (() => new Date());
  return {
    kind: "demo",
    async send(req) {
      if (opts.delayMs) await new Promise((r) => setTimeout(r, opts.delayMs));

      // Offer change explanations: only the values in the diff.
      if (req.tools.some((t) => t.name === "explain_offer_change")) {
        const rows = (jsonAfter(userText(req), "difference):") ?? []) as { field: string; before: string; after: string; difference: string }[];
        const parts = rows.slice(0, 3).map((r) => (/^[+-]/.test(r.difference) ? `${r.field} went from ${r.before} to ${r.after}, a change of ${r.difference}` : `${r.field} changed from ${r.before} to ${r.after}`));
        const summary = parts.length ? `${parts.join(". ")}.${rows.length > 3 ? ` ${rows.length - 3} other ${rows.length - 3 === 1 ? "field" : "fields"} changed too; see the table.` : ""} Check the table for the exact figures.` : "Nothing in the offer changed.";
        return message([toolCall("explain_offer_change", { summary })]);
      }

      // Benefits explainer.
      if (req.tools.some((t) => t.name === "benefits_explainer")) {
        const text = userText(req);
        if (text.includes("Bluepine")) return message([toolCall("benefits_explainer", DEMO_BENEFITS)]);
        return message([
          toolCall("benefits_explainer", {
            plans: [{ name: "Your plan", plainLanguage: "Demo mode explains the sample summary only. Choose Use Sample Text to see a full example." }],
            comparison: { fields: ["Deductible", "Out-of-Pocket Maximum"], rows: [{ plan: "Your plan", values: [NOT_IN_DOCUMENT, NOT_IN_DOCUMENT] }] },
            questionsForHr: ["Can you send the full plan summary for each option?"],
            terms: DEMO_BENEFITS.terms,
          }),
        ]);
      }

      // Interview debriefs.
      if (req.tools.some((t) => t.name === "interview_debrief")) {
        const data = (jsonAfter(userText(req), "Interview debrief:") ?? {}) as { opportunity?: string; interviewers?: string[]; notes?: string };
        const company = (data.opportunity ?? "the team").split(",")[0];
        const people = data.interviewers ?? [];
        return message([
          toolCall("interview_debrief", {
            summary: `A solid conversation with ${company}. Your notes show good rapport and clear examples, with one question you'd like to answer more fully.`,
            strongMoments: ["Clear story about shipping a project end to end", "Good questions about how the team measures success"],
            gaps: ["The question on prioritizing competing requests could use a sharper example"],
            followUps: [{ action: `Send thank-you notes to the ${company} interviewers` }, { action: "Write a short example on prioritization to share if asked" }],
            thankYouNotes: people.map((p) => ({
              interviewer: p,
              note: `Hi ${p.split(" ")[0]},\n\nThank you for taking the time to talk with me today. I enjoyed hearing how the team works, and I'm even more excited about the role at ${company}.\n\nBest regards,`,
            })),
          }),
        ]);
      }

      // Follow-up drafts.
      if (req.tools.some((t) => t.name === "draft_message")) {
        const m = req.messages[0];
        const text = typeof m.content === "string" ? m.content : "";
        let company = "the team";
        let role = "the role";
        let contact: string | undefined;
        try {
          const data = JSON.parse(text.slice(text.indexOf("{")));
          company = data.opportunity.company;
          role = data.opportunity.roleTitle;
          contact = data.contacts?.[0]?.name?.split(" ")[0];
        } catch {
          // keep the generic wording
        }
        return message([
          toolCall("draft_message", {
            subject: `Following up: ${role}`,
            body: `Hi ${contact ?? "there"},\n\nI wanted to follow up on the ${role} role at ${company}. I'm still very interested and would be glad to share anything else that helps. Is there an update on next steps?\n\nThanks for your time,`,
          }),
        ]);
      }

      const { prompt, rounds, results } = readTurn(req.messages);
      const intent = intentOf(prompt);
      const last = (name: string) => [...results].reverse().find((r) => r.name === name)?.data;

      switch (intent) {
        case "waiting": {
          if (rounds === 0) return message([toolCall("search_opportunities", { ballInCourt: "me", onHold: false, openOnly: true })]);
          const opps = (last("search_opportunities")?.opportunities ?? []) as OppRow[];
          if (!opps.length) return answer("Nothing is waiting on you right now. Every open opportunity is either with the employer or on hold.");
          return answer(
            `${opps.length === 1 ? "1 opportunity is" : `${opps.length} opportunities are`} waiting on you:\n${list(opps.map((o) => `${o.company}: ${o.nextAction ?? "no next step set yet"}${o.nextActionDue ? ` (due ${format(new Date(`${o.nextActionDue}T12:00:00`), "MMM d")})` : ""}`))}`,
            opps.map((o) => o.id),
          );
        }
        case "quiet": {
          if (rounds === 0) return message([toolCall("search_opportunities", { ballInCourt: "them", onHold: false, staleOnly: true })]);
          const opps = (last("search_opportunities")?.opportunities ?? []) as OppRow[];
          if (!opps.length) return answer("Nothing is going quiet. Everything you're waiting on has had activity recently.");
          return answer(
            `${opps.length === 1 ? "1 application is" : `${opps.length} applications are`} going quiet:\n${list(opps.map((o) => `${o.company}: ${o.daysSinceLastActivity} days without activity`))}\nA short follow-up often restarts things.`,
            opps.map((o) => o.id),
          );
        }
        case "prep": {
          if (rounds === 0) return message([toolCall("list_interviews", { range: "upcoming" })]);
          const ivs = (last("list_interviews")?.interviews ?? []) as { interviewId: string; opportunityId: string; company: string; round?: string; interviewers: string[] }[];
          const next = ivs[0];
          if (!next) return answer("I don't see any upcoming interviews in your C3 data. Schedule one first, and I can prepare a brief for it.");
          if (rounds === 1) return message([toolCall("get_opportunity", { id: next.opportunityId }), toolCall("list_events", { opportunityId: next.opportunityId, limit: 10 })]);
          const opp = (last("get_opportunity") ?? {}) as { company?: string; roleTitle?: string; notes?: string; nextAction?: string; ballInCourt?: string; contacts?: { name: string; title?: string }[] };
          const events = (last("list_events")?.events ?? []) as { type: string; date: string; summary: string }[];
          if (rounds === 2) {
            const people = next.interviewers.length ? next.interviewers.map((name) => ({ name })) : (opp.contacts ?? []).map((c) => ({ name: c.name, role: c.title }));
            return message([
              toolCall("prep_brief", {
                opportunityId: next.opportunityId,
                interviewId: next.interviewId,
                companySnapshot: opp.notes?.trim() || `${opp.company} is hiring for ${opp.roleTitle}. You haven't saved notes about the company yet.`,
                timelineRecap: events.length ? events.slice(0, 5).map((e) => `${e.date.slice(0, 10)}: ${e.type}. ${e.summary}`) : ["No activity logged yet."],
                whoYoureMeeting: people,
                likelyQuestions: [
                  "Walk me through a product you took from idea to launch.",
                  "How do you decide what not to build?",
                  "Tell me about a time you disagreed with engineering. What happened?",
                  "How do you measure whether a feature worked?",
                  `Why ${opp.company}, and why this role now?`,
                ],
                questionsToAsk: ["What would success look like in the first 90 days?", "What's the biggest challenge the team is facing this year?", "How do product and engineering plan work together?"],
                openLoops: opp.ballInCourt?.startsWith("me") && opp.nextAction ? [opp.nextAction] : [],
              }),
            ]);
          }
          return answer(`Here's your prep brief for ${next.company}${next.round ? `, ${next.round} round` : ""}. The likely questions are sample questions for demo mode.`, [next.opportunityId]);
        }
        case "resume": {
          if (rounds === 0) return message([toolCall("build_report", { metric: "response_rate", groupBy: "resume_version", range: "all", chart: "bar" })]);
          const summary = String(last("build_report")?.summary ?? "");
          return answer(`Here's the response rate for each resume version, worked out by C3 from your applications. ${summary}`);
        }
        case "action": {
          if (rounds === 0) return message([toolCall("search_opportunities", { includeClosed: false })]);
          const opps = (last("search_opportunities")?.opportunities ?? []) as OppRow[];
          const p = prompt.toLowerCase();
          const match = opps.find((o) => p.includes(o.company.toLowerCase().split(" ")[0]));
          if (!match) return answer("I couldn't tell which opportunity you meant. Try naming the company, for example \"move Driftglass to Interviewing\".");
          if (rounds === 1) {
            const calls: Block[] = [];
            if (/\bmove\b|\bto interviewing\b/.test(p)) calls.push(toolCall("move_stage", { opportunityId: match.id, stageId: p.includes("offer") ? "offer" : p.includes("screen") ? "screening" : "interviewing" }));
            if (p.includes("schedule") || p.includes("interview at") || /\d\s*(am|pm)/.test(p)) {
              const start = proposedStart(p, now());
              calls.push(
                toolCall("schedule_interview", {
                  opportunityId: match.id,
                  start: format(start, "yyyy-MM-dd'T'HH:mm:ssxxx"),
                  durationMinutes: 45,
                  format: p.includes("onsite") ? "Onsite" : p.includes("phone") ? "Phone" : "Zoom",
                }),
              );
            }
            if (!calls.length) return answer(`I found ${match.company}, but couldn't tell what to change. Try "move ${match.company} to Interviewing".`, [match.id]);
            return message(calls);
          }
          return answer(`I've prepared ${results.filter((r) => r.data.status === "proposed").length > 1 ? "these changes" : "this change"} for ${match.company}. Review the card and choose Apply when it looks right.`, [match.id]);
        }
        default:
          return answer(
            "In demo mode, Ask C3 answers the suggested questions with sample replies, and can prepare a change like \"move Driftglass to Interviewing and schedule a Zoom interview Thursday at 2pm\". Add your own API key in Settings to ask anything about your own data.",
          );
      }
    },
  };
}

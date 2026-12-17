import { compSummary, daysQuiet, findStage } from "@/lib/derive";
import type { BallInCourt, C3Document, Opportunity } from "@/lib/schema";

/**
 * Data minimization. Tool results are built here, field by field, so the model
 * only sees what a result needs. Contact emails, the API key and the raw
 * backup document are never sent. With Hide Comp on, every comp field is left
 * out and money amounts in free text are masked.
 */

export const COMP_HIDDEN_NOTE = "(comp hidden)";

// $150k, $150,000, $85/hr, 150k USD, 150K
const MONEY = /\$\s?\d[\d,]*(?:\.\d+)?\s?[kKmM]?|\b\d[\d,]*(?:\.\d+)?\s?[kK]\b|\b\d[\d,]*(?:\.\d+)?\s?(?:USD|usd)\b/g;

/** Free text with money amounts masked when comp is hidden. */
export function redact(text: string | undefined, hideComp: boolean): string | undefined {
  if (text === undefined || !hideComp) return text;
  return text.replace(MONEY, "[comp hidden]");
}

export function oppLabel(o: Pick<Opportunity, "company" | "roleTitle">): string {
  return `${o.company}, ${o.roleTitle}`;
}

/** Next Move (stored as ballInCourt), spelled out for the model. */
const NEXT_MOVE_TEXT: Record<BallInCourt, string> = {
  me: "me (Your Move: the person's move)",
  them: "them (Waiting on Them: waiting on the employer)",
  none: "none (No Action Needed: nothing pending, usually closed)",
};

/** The short form used in search results and as citation targets. */
export function oppSummary(doc: C3Document, o: Opportunity, now: Date, hideComp: boolean) {
  const resume = doc.resumeVersions.find((r) => r.id === o.resumeVersionId);
  return {
    id: o.id,
    company: o.company,
    roleTitle: o.roleTitle,
    stage: findStage(doc, o.stageId)?.name ?? o.stageId,
    stageId: o.stageId,
    stageGroup: findStage(doc, o.stageId)?.group,
    ballInCourt: NEXT_MOVE_TEXT[o.ballInCourt],
    nextAction: redact(o.nextAction, hideComp),
    nextActionDue: o.nextActionDue,
    onHold: o.onHold,
    onHoldResumeDate: o.onHoldResumeDate,
    daysSinceLastActivity: daysQuiet(doc, o, now),
    source: o.source,
    resumeVersion: resume?.name,
  };
}

/** Full detail for one opportunity. Contacts carry no email address. */
export function oppDetail(doc: C3Document, o: Opportunity, now: Date, hideComp: boolean) {
  const contacts = o.contactIds
    .map((id) => doc.contacts.find((c) => c.id === id))
    .filter((c) => !!c)
    .map((c) => ({ name: c.name, title: c.title, type: c.type }));
  return {
    ...oppSummary(doc, o, now, hideComp),
    location: o.location,
    workMode: o.workMode,
    closedReason: o.closedReason,
    interviewRounds: o.interviewRounds.map((r) => ({ name: r.name, status: r.status })),
    contacts,
    notes: redact(o.notes, hideComp),
    comp: hideComp ? COMP_HIDDEN_NOTE : (compSummary(o.comp) ?? "none recorded"),
  };
}

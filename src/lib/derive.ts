import {
  addDays,
  differenceInCalendarDays,
  formatDistanceToNowStrict,
  isBefore,
  isSameDay,
  startOfDay,
} from "date-fns";
import {
  STAGE_IDS,
  type BallInCourt,
  type C3Document,
  type C3Event,
  type CompPackage,
  type EventType,
  type Interview,
  type Opportunity,
  type Stage,
  type StageGroup,
} from "@/lib/schema";

// ---------------------------------------------------------------------------
// Stages
// ---------------------------------------------------------------------------

export function stagesInGroup(stages: Stage[], group: StageGroup, includeHidden = false): Stage[] {
  return stages.filter((s) => s.group === group && (includeHidden || !s.hidden));
}

export function findStage(doc: C3Document, stageId: string): Stage | undefined {
  return doc.workspace.stageConfig.stages.find((s) => s.id === stageId);
}

export function stageGroupOf(doc: C3Document, opp: Opportunity): StageGroup | undefined {
  return findStage(doc, opp.stageId)?.group;
}

/** Prospecting or Active: still in play. Placed and Closed are done. */
export function isOpen(doc: C3Document, opp: Opportunity): boolean {
  const g = stageGroupOf(doc, opp);
  return g === "prospecting" || g === "active";
}

export const CELEBRATION_STAGES: ReadonlySet<string> = new Set([
  STAGE_IDS.interviewing,
  STAGE_IDS.offer,
]);

// ---------------------------------------------------------------------------
// Next Move and freshness
// ---------------------------------------------------------------------------

const EMPLOYER_SIDE_TYPES: ReadonlySet<EventType> = new Set([
  "outreach",
  "email",
  "screen",
  "interview",
  "feedback",
  "offer",
]);

/**
 * Default Next Move change when logging an event. Employer-side activity
 * makes it your move; applying means waiting on them; a rejection means no
 * action is needed. Other types leave it unchanged. The event form shows this
 * as an editable default.
 */
export function defaultBallForEvent(type: EventType): BallInCourt | undefined {
  if (type === "applied") return "them";
  if (type === "rejection") return "none";
  if (EMPLOYER_SIDE_TYPES.has(type)) return "me";
  return undefined;
}

/** Next Move a new opportunity starts with: waiting after applying, nothing for closed, otherwise your move. */
export function defaultNextMoveForStage(doc: C3Document | null | undefined, stageId: string): BallInCourt {
  if (doc && findStage(doc, stageId)?.group === "closed") return "none";
  return stageId === STAGE_IDS.applied ? "them" : "me";
}

/**
 * Next Move after a stage change. Into the Closed group: nothing is pending.
 * Out of Closed into Prospecting or Active: the person decides what's next.
 * Anything else (including Placed, which still has onboarding tasks) keeps
 * the current value.
 */
export function nextMoveAfterMove(current: BallInCourt, from: Stage | undefined, to: Stage): BallInCourt {
  if (to.group === "closed") return "none";
  if (from?.group === "closed" && (to.group === "prospecting" || to.group === "active")) return "me";
  return current;
}

export function eventsFor(doc: C3Document, opportunityId: string): C3Event[] {
  return doc.events
    .filter((e) => e.opportunityId === opportunityId)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

/** Latest event date for the opportunity, falling back to updatedAt. */
export function lastActivity(doc: C3Document, opp: Opportunity): Date {
  let latest: number | null = null;
  for (const e of doc.events) {
    if (e.opportunityId !== opp.id) continue;
    const t = Date.parse(e.date);
    if (latest === null || t > latest) latest = t;
  }
  return new Date(latest ?? Date.parse(opp.updatedAt));
}

export function daysQuiet(doc: C3Document, opp: Opportunity, now: Date): number {
  return Math.max(0, differenceInCalendarDays(now, lastActivity(doc, opp)));
}

export function isStale(doc: C3Document, opp: Opportunity, now: Date): boolean {
  return isOpen(doc, opp) && daysQuiet(doc, opp, now) >= doc.workspace.settings.staleAfterDays;
}

export function quietLabel(days: number): string {
  return `${days} ${days === 1 ? "Day" : "Days"} Quiet`;
}

// ---------------------------------------------------------------------------
// Interviews
// ---------------------------------------------------------------------------

export function interviewsFor(doc: C3Document, opportunityId: string): Interview[] {
  return doc.interviews
    .filter((i) => i.opportunityId === opportunityId)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export function nextInterview(doc: C3Document, opportunityId: string, now: Date): Interview | undefined {
  return interviewsFor(doc, opportunityId).find((i) => Date.parse(i.start) >= now.getTime());
}

export function upcomingInterviews(doc: C3Document, now: Date): Interview[] {
  return doc.interviews
    .filter((i) => Date.parse(i.start) + i.durationMinutes * 60_000 >= now.getTime())
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}

export function pastInterviews(doc: C3Document, now: Date): Interview[] {
  return doc.interviews
    .filter((i) => Date.parse(i.start) + i.durationMinutes * 60_000 < now.getTime())
    .sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
}

/** Group items by local calendar day, preserving order. */
export function groupByDay<T>(items: T[], getDate: (item: T) => Date): { day: Date; items: T[] }[] {
  const groups: { day: Date; items: T[] }[] = [];
  for (const item of items) {
    const d = getDate(item);
    const last = groups[groups.length - 1];
    if (last && isSameDay(last.day, d)) last.items.push(item);
    else groups.push({ day: startOfDay(d), items: [item] });
  }
  return groups;
}

/** "Round 2 of 3": the first round not yet done or skipped. */
export function roundProgress(opp: Opportunity): { current: number; total: number } | null {
  const total = opp.interviewRounds.length;
  if (total === 0) return null;
  const idx = opp.interviewRounds.findIndex((r) => r.status === "upcoming");
  return { current: idx === -1 ? total : idx + 1, total };
}

// ---------------------------------------------------------------------------
// Today view
// ---------------------------------------------------------------------------

export interface TodayData {
  interviewsThisWeek: Interview[];
  yourMove: Opportunity[];
  goingQuiet: Opportunity[];
  recentActivity: C3Event[];
}

export function isOverdue(opp: Opportunity, now: Date): boolean {
  return !!opp.nextActionDue && isBefore(startOfDay(parseDue(opp.nextActionDue)), startOfDay(now));
}

/** Due dates are stored as YYYY-MM-DD; parse them as local dates, not UTC. */
export function parseDue(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
}

export function computeToday(doc: C3Document, now: Date): TodayData {
  const weekEnd = addDays(startOfDay(now), 7);
  const interviewsThisWeek = doc.interviews
    .filter((i) => {
      const t = Date.parse(i.start);
      return t >= startOfDay(now).getTime() && t < weekEnd.getTime();
    })
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));

  const open = doc.opportunities.filter((o) => isOpen(doc, o) && !o.onHold);

  // "none" (No Action Needed) cards never appear in either list.
  const yourMove = open
    .filter((o) => o.ballInCourt === "me")
    .sort((a, b) => {
      const da = a.nextActionDue ? parseDue(a.nextActionDue).getTime() : Number.POSITIVE_INFINITY;
      const db = b.nextActionDue ? parseDue(b.nextActionDue).getTime() : Number.POSITIVE_INFINITY;
      return da - db || a.company.localeCompare(b.company);
    });

  const goingQuiet = open
    .filter((o) => o.ballInCourt === "them" && isStale(doc, o, now))
    .sort((a, b) => daysQuiet(doc, b, now) - daysQuiet(doc, a, now));

  const weekAgo = addDays(now, -7).getTime();
  const recentActivity = doc.events
    .filter((e) => {
      const t = Date.parse(e.date);
      return t >= weekAgo && t <= now.getTime() + 60_000;
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  return { interviewsThisWeek, yourMove, goingQuiet, recentActivity };
}

// ---------------------------------------------------------------------------
// Resumes
// ---------------------------------------------------------------------------

const SCREENING_SIGNAL_EVENTS: ReadonlySet<EventType> = new Set(["screen", "interview", "offer"]);

/** True if the opportunity is at Recruiter Screening or later, or history shows it got there. */
export function reachedScreening(doc: C3Document, opp: Opportunity): boolean {
  const stages = doc.workspace.stageConfig.stages;
  const stage = stages.find((s) => s.id === opp.stageId);
  if (stage?.group === "placed") return true;
  if (stage?.group === "active") {
    const active = stages.filter((s) => s.group === "active");
    const screenIdx = active.findIndex((s) => s.id === STAGE_IDS.screening);
    if (screenIdx !== -1 && active.findIndex((s) => s.id === opp.stageId) >= screenIdx) return true;
  }
  if (opp.interviewRounds.some((r) => r.status === "done")) return true;
  return doc.events.some((e) => e.opportunityId === opp.id && SCREENING_SIGNAL_EVENTS.has(e.type));
}

export function resumeStats(doc: C3Document, resumeId: string) {
  const used = doc.opportunities.filter((o) => o.resumeVersionId === resumeId);
  const reached = used.filter((o) => reachedScreening(doc, o)).length;
  return {
    used: used.length,
    reached,
    rate: used.length ? Math.round((reached / used.length) * 100) : null,
  };
}

// ---------------------------------------------------------------------------
// Metrics and signals (Today). Plain rules over the person's own data: no AI,
// nothing leaves the browser.
// ---------------------------------------------------------------------------

/** Sent an application: logged an "applied" event, or the stage is Active or later. */
export function hasApplied(doc: C3Document, opp: Opportunity): boolean {
  const g = stageGroupOf(doc, opp);
  if (g === "placed") return true;
  if (g === "active" && opp.stageId !== STAGE_IDS.contacted) return true;
  return doc.events.some((e) => e.opportunityId === opp.id && e.type === "applied");
}

export interface TodayMetrics {
  active: number;
  addedThisWeek: number;
  interviewsThisWeek: number;
  nextInterview?: { interview: Interview; opportunity?: Opportunity };
  applied: number;
  responded: number;
  responseRate: number | null;
  yourMove: number;
  overdue: number;
}

export function computeMetrics(doc: C3Document, now: Date, today = computeToday(doc, now)): TodayMetrics {
  const open = doc.opportunities.filter((o) => isOpen(doc, o) && !o.onHold);
  const weekAgo = addDays(now, -7).getTime();
  const applied = doc.opportunities.filter((o) => hasApplied(doc, o));
  const responded = applied.filter((o) => reachedScreening(doc, o)).length;
  const next = upcomingInterviews(doc, now)[0];
  return {
    active: open.length,
    addedThisWeek: doc.opportunities.filter((o) => Date.parse(o.createdAt) >= weekAgo).length,
    interviewsThisWeek: today.interviewsThisWeek.length,
    nextInterview: next
      ? { interview: next, opportunity: doc.opportunities.find((o) => o.id === next.opportunityId) }
      : undefined,
    applied: applied.length,
    responded,
    responseRate: applied.length ? Math.round((responded / applied.length) * 100) : null,
    yourMove: today.yourMove.length,
    overdue: today.yourMove.filter((o) => isOverdue(o, now)).length,
  };
}

export type SignalTone = "risk" | "attention" | "opportunity";

export interface Signal {
  id: string;
  tone: SignalTone;
  title: string;
  detail: string;
  /** In-page anchor or app route. */
  href: string;
  linkLabel: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The few things most worth the person's attention, highest priority first.
 * Each rule is deliberately simple so the reason is obvious from the text.
 */
export function computeSignals(doc: C3Document, now: Date, limit = 3, today = computeToday(doc, now)): Signal[] {
  const out: Signal[] = [];
  const oppById = (id: string) => doc.opportunities.find((o) => o.id === id);

  const overdue = today.yourMove.filter((o) => isOverdue(o, now));
  if (overdue.length) {
    const first = overdue[0];
    out.push({
      id: "overdue",
      tone: "risk",
      title: overdue.length === 1 ? "A next step is overdue" : `${overdue.length} next steps are overdue`,
      detail: `${first.company}: ${first.nextAction ?? "decide on a next step"}${overdue.length > 1 ? `, and ${plural(overdue.length - 1, "more")}` : ""}.`,
      href: "#your-move",
      linkLabel: "Review Your Move",
    });
  }

  const soon = today.interviewsThisWeek.find((i) => Date.parse(i.start) >= now.getTime());
  if (soon) {
    const o = oppById(soon.opportunityId);
    const round = o?.interviewRounds.find((r) => r.id === soon.roundId);
    const start = new Date(soon.start);
    out.push({
      id: "interview",
      tone: "opportunity",
      title: `Interview ${relativeTime(start)}${o ? ` with ${o.company}` : ""}`,
      detail: `${round ? `${round.name}, ` : ""}${formatDateTimeWithZone(start)}. A good moment to review notes and contacts.`,
      href: o ? `/opportunity/?id=${o.id}` : "/interviews/",
      linkLabel: o ? `Open ${o.company}` : "Open Interviews",
    });
  }

  const offers = doc.opportunities.filter((o) => o.stageId === STAGE_IDS.offer);
  if (offers.length) {
    out.push({
      id: "offer",
      tone: "opportunity",
      title: offers.length === 1 ? `Offer in hand from ${offers[0].company}` : `${offers.length} offers in hand`,
      detail: "Compare the packages and plan your response before the deadline.",
      href: `/opportunity/?id=${offers[0].id}`,
      linkLabel: `Open ${offers[0].company}`,
    });
  }

  if (today.goingQuiet.length) {
    const top = today.goingQuiet[0];
    out.push({
      id: "quiet",
      tone: "attention",
      title: today.goingQuiet.length === 1 ? "An application is going quiet" : `${today.goingQuiet.length} applications are going quiet`,
      detail: `Longest wait: ${top.company}, ${plural(daysQuiet(doc, top, now), "day")} without a reply. A short follow-up often restarts things.`,
      href: "#going-quiet",
      linkLabel: "See Who's Going Quiet",
    });
  }

  let best: { name: string; rate: number; used: number } | undefined;
  for (const r of doc.resumeVersions) {
    const st = resumeStats(doc, r.id);
    if (st.used >= 3 && st.rate !== null && (!best || st.rate > best.rate)) best = { name: r.name, rate: st.rate, used: st.used };
  }
  if (best && best.rate > 0) {
    out.push({
      id: "resume",
      tone: "opportunity",
      title: `"${best.name}" is your strongest resume`,
      detail: `${best.rate}% of the ${best.used} applications that used it reached a recruiter screen or further.`,
      href: "/resumes/",
      linkLabel: "Compare Resumes",
    });
  }

  const activeCount = doc.opportunities.filter((o) => stageGroupOf(doc, o) === "active" && !o.onHold).length;
  const prospects = doc.opportunities.filter((o) => stageGroupOf(doc, o) === "prospecting" && !o.onHold).length;
  if (doc.opportunities.length > 0 && activeCount < 3) {
    out.push({
      id: "thin",
      tone: "attention",
      title: "Your active pipeline is thin",
      detail: prospects
        ? `Only ${plural(activeCount, "application")} in progress, with ${plural(prospects, "role")} waiting in Prospecting.`
        : `Only ${plural(activeCount, "application")} in progress. Adding a few leads keeps momentum up.`,
      href: "/pipeline/",
      linkLabel: "Open the Pipeline",
    });
  }

  return out.slice(0, limit);
}

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

const moneyFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export function formatMoney(n: number): string {
  return moneyFmt.format(n);
}

const accountingFmt = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Tidy a typed money amount into accounting format ("168000" becomes
 * "$168,000.00"). Text that isn't a plain amount is returned as typed so the
 * form's own validation can explain the problem.
 */
export function formatMoneyInput(value: string): string {
  const t = value.replace(/[$,\s]/g, "");
  if (!t || !/^\d*\.?\d*$/.test(t) || t === ".") return value;
  return accountingFmt.format(Number(t));
}

const RATE_SUFFIX: Record<CompPackage["rateType"], string> = {
  salary: "/yr",
  hourly: "/hr",
  contract: " contract",
};

/** One-line comp summary, or null when there's nothing to show. */
export function compSummary(comp: CompPackage | undefined): string | null {
  if (!comp) return null;
  const { baseMin, baseMax } = comp;
  let base: string | null = null;
  if (baseMin !== undefined && baseMax !== undefined && baseMin !== baseMax) {
    base = `${formatMoney(baseMin)} to ${formatMoney(baseMax)}`;
  } else if (baseMin !== undefined || baseMax !== undefined) {
    base = formatMoney((baseMin ?? baseMax) as number);
  }
  if (base) return `${base}${RATE_SUFFIX[comp.rateType]}`;
  return comp.postedRange ? `Posted ${comp.postedRange}` : null;
}

/** "3:00 PM EST": absolute time with timezone, in the viewer's zone. */
export function formatTimeWithZone(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(d);
}

/** "Fri, Dec 5, 3:00 PM EST" */
export function formatDateTimeWithZone(d: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(d);
}

export function formatDayHeading(d: Date, now: Date): string {
  const full = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(d);
  const diff = differenceInCalendarDays(d, now);
  if (diff === 0) return `Today, ${full}`;
  if (diff === 1) return `Tomorrow, ${full}`;
  if (diff === -1) return `Yesterday, ${full}`;
  return full;
}

export function formatDate(d: Date): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(d);
}

/** "in 2 hours" / "3 days ago". Always paired with an absolute time in the UI. */
export function relativeTime(d: Date): string {
  return formatDistanceToNowStrict(d, { addSuffix: true });
}

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  outreach: "Outreach",
  applied: "Applied",
  email: "Email",
  call: "Call",
  screen: "Screen",
  interview: "Interview",
  feedback: "Feedback",
  comp_mentioned: "Comp mentioned",
  rejection: "Rejection",
  offer: "Offer",
  note: "Note",
};

export const CONTACT_TYPE_LABELS = {
  recruiter: "Recruiter",
  hiring_manager: "Hiring manager",
  referrer: "Referrer",
  interviewer: "Interviewer",
} as const;

/** Local YYYY-MM-DD for <input type="date">. */
export function toDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Local YYYY-MM-DDTHH:mm for <input type="datetime-local">. */
export function toDateTimeInputValue(d: Date): string {
  const h = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${toDateInputValue(d)}T${h}:${min}`;
}

/** Convert a datetime-local value (viewer's zone) to ISO 8601 with the local offset. */
export function localInputToIsoWithOffset(value: string): string {
  const d = new Date(value);
  const offsetMin = -d.getTimezoneOffset();
  const sign = offsetMin >= 0 ? "+" : "-";
  const abs = Math.abs(offsetMin);
  const oh = String(Math.floor(abs / 60)).padStart(2, "0");
  const om = String(abs % 60).padStart(2, "0");
  return `${toDateTimeInputValue(d)}:00${sign}${oh}:${om}`;
}

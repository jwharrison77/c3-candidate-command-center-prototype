import { daysBetween } from "@/lib/team/onboarding";
import { PIPELINE_STAGES, type Candidate, type CandidateStage, type ComplianceItem, type Hire, type MonthlyStat, type OnboardingTask, type PipelineStage, type Requisition, type TaskOwner, type TeamDoc } from "@/lib/team/schema";

/**
 * Hiring Team dashboard numbers. Pure functions of the document and today's
 * date (YYYY-MM-DD), so they're easy to test and the same in every view.
 */

export type DueStatus = "overdue" | "today" | "soon" | "later" | "done";

export function dueStatus(dueDate: string, today: string, done = false, soonDays = 7): DueStatus {
  if (done) return "done";
  const days = daysBetween(today, dueDate);
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  return days <= soonDays ? "soon" : "later";
}

// ---------------------------------------------------------------------------
// Requisitions
// ---------------------------------------------------------------------------

export type ReqHealth = "overdue" | "at-risk" | "on-track" | "on-hold" | "filled";

export const openings = (r: Requisition) => Math.max(0, r.headcount - r.filled);

export type PipelineCounts = Record<PipelineStage, number>;

const emptyCounts = (): PipelineCounts => ({ applied: 0, screening: 0, interviewing: 0, offer: 0 });

/** How many active candidates sit in each stage, for one requisition or several. */
export function pipelineCounts(candidates: Candidate[], requisitionIds: string | string[]): PipelineCounts {
  const ids = new Set(typeof requisitionIds === "string" ? [requisitionIds] : requisitionIds);
  const counts = emptyCounts();
  for (const c of candidates) {
    if (ids.has(c.requisitionId) && isActiveStage(c.stage)) counts[c.stage] += 1;
  }
  return counts;
}

export function isActiveStage(stage: CandidateStage): stage is PipelineStage {
  return (PIPELINE_STAGES as readonly string[]).includes(stage);
}

export const candidatesFor = (doc: TeamDoc, requisitionId: string) => doc.candidates.filter((c) => c.requisitionId === requisitionId);

/** Days in the current stage. */
export const daysInStage = (c: Candidate, today: string) => Math.max(0, daysBetween(c.stageChangedAt, today));

/** An active candidate with no movement for this long is flagged as stalled. */
export const STALLED_DAYS = 10;

/** Stalled candidates on open requisitions, longest wait first. */
export function stalledCandidates(doc: TeamDoc, today: string): { candidate: Candidate; req: Requisition; days: number }[] {
  const open = new Map(doc.requisitions.filter((r) => r.status === "open").map((r) => [r.id, r]));
  return doc.candidates
    .filter((c) => isActiveStage(c.stage) && open.has(c.requisitionId) && daysInStage(c, today) >= STALLED_DAYS)
    .map((c) => ({ candidate: c, req: open.get(c.requisitionId)!, days: daysInStage(c, today) }))
    .sort((a, b) => b.days - a.days || a.candidate.name.localeCompare(b.candidate.name));
}

/**
 * Past its target start with openings left is overdue. Within three weeks of
 * the target with no offer out is at risk.
 */
export function reqHealth(r: Requisition, today: string, offersOut: number): ReqHealth {
  if (r.status === "filled" || openings(r) === 0) return "filled";
  if (r.status === "on-hold") return "on-hold";
  const days = daysBetween(today, r.targetStartDate);
  if (days < 0) return "overdue";
  if (days <= 21 && offersOut === 0) return "at-risk";
  return "on-track";
}

const HEALTH_ORDER: Record<ReqHealth, number> = { overdue: 0, "at-risk": 1, "on-track": 2, "on-hold": 3, filled: 4 };
const PRIORITY_ORDER = { critical: 0, high: 1, normal: 2 } as const;

export interface ReqSummary {
  req: Requisition;
  health: ReqHealth;
  daysOpen: number;
  counts: PipelineCounts;
  /** Active candidates (applied through offer). */
  active: number;
}

export function reqSummary(doc: TeamDoc, r: Requisition, today: string): ReqSummary {
  const counts = pipelineCounts(doc.candidates, r.id);
  return {
    req: r,
    health: reqHealth(r, today, counts.offer),
    daysOpen: daysBetween(r.openedAt, today),
    counts,
    active: PIPELINE_STAGES.reduce((s, k) => s + counts[k], 0),
  };
}

const byRisk = (a: ReqSummary, b: ReqSummary) =>
  HEALTH_ORDER[a.health] - HEALTH_ORDER[b.health] || PRIORITY_ORDER[a.req.priority] - PRIORITY_ORDER[b.req.priority] || b.daysOpen - a.daysOpen;

/** Every requisition, worst health first, then priority, then oldest. */
export function allRequisitions(doc: TeamDoc, today: string): ReqSummary[] {
  return doc.requisitions.map((r) => reqSummary(doc, r, today)).sort(byRisk);
}

/** Open needs only (not filled). */
export function hiringNeeds(doc: TeamDoc, today: string): ReqSummary[] {
  return allRequisitions(doc, today).filter((s) => s.req.status !== "filled");
}

// ---------------------------------------------------------------------------
// Attention list: onboarding tasks and compliance dates
// ---------------------------------------------------------------------------

export interface AttentionItem {
  id: string;
  title: string;
  /** Who or what it's for, like the new hire's name. */
  context: string;
  dueDate: string;
  status: Exclude<DueStatus, "done" | "later">;
  compliance: boolean;
  href: string;
  source: "onboarding" | "team";
  owner: TaskOwner;
  hireId?: string;
  taskId?: string;
  /** The template task it came from, for guidance. */
  key?: string;
  /** Days until due, negative when overdue. */
  daysUntil: number;
}

/** Everything overdue or due within `windowDays`, most urgent first. */
export function attentionItems(doc: TeamDoc, today: string, windowDays = 7): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const h of doc.hires) {
    for (const t of h.tasks) {
      const status = dueStatus(t.dueDate, today, !!t.doneAt, windowDays);
      if (status === "done" || status === "later") continue;
      items.push({ id: t.id, title: t.title, context: `${h.name}, ${h.role}`, dueDate: t.dueDate, status, compliance: t.compliance, href: `/team/onboarding/#hire-${h.id}`, source: "onboarding", owner: t.owner, hireId: h.id, taskId: t.id, key: t.key, daysUntil: daysBetween(today, t.dueDate) });
    }
  }
  for (const c of doc.compliance) {
    const status = dueStatus(c.dueDate, today, !!c.doneAt, windowDays);
    if (status === "done" || status === "later") continue;
    items.push({ id: c.id, title: c.title, context: "Team compliance", dueDate: c.dueDate, status, compliance: true, href: "/team/#compliance", source: "team", owner: c.owner, daysUntil: daysBetween(today, c.dueDate) });
  }
  const rank = { overdue: 0, today: 1, soon: 2 } as const;
  return items.sort((a, b) => rank[a.status] - rank[b.status] || a.dueDate.localeCompare(b.dueDate) || Number(b.compliance) - Number(a.compliance));
}

export function upcomingCompliance(doc: TeamDoc, today: string): (ComplianceItem & { status: DueStatus; daysUntil: number })[] {
  return doc.compliance
    .map((c) => ({ ...c, status: dueStatus(c.dueDate, today, !!c.doneAt, 14), daysUntil: daysBetween(today, c.dueDate) }))
    .sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt) || a.dueDate.localeCompare(b.dueDate));
}

// ---------------------------------------------------------------------------
// Onboarding progress
// ---------------------------------------------------------------------------

export interface HireProgress {
  done: number;
  total: number;
  overdue: number;
  overdueCompliance: number;
  /** Days until the start date (negative once started). */
  startsIn: number;
}

export function hireProgress(h: Hire, today: string): HireProgress {
  const overdueTasks = h.tasks.filter((t) => dueStatus(t.dueDate, today, !!t.doneAt) === "overdue");
  return {
    done: h.tasks.filter((t) => t.doneAt).length,
    total: h.tasks.length,
    overdue: overdueTasks.length,
    overdueCompliance: overdueTasks.filter((t) => t.compliance).length,
    startsIn: daysBetween(today, h.startDate),
  };
}

export function taskStatus(t: OnboardingTask, today: string): DueStatus {
  return dueStatus(t.dueDate, today, !!t.doneAt);
}

// ---------------------------------------------------------------------------
// Metrics by period
// ---------------------------------------------------------------------------

export const PERIODS = ["month", "quarter", "year"] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABELS: Record<Period, string> = { month: "This Month", quarter: "Last 3 Months", year: "Last 12 Months" };
const PERIOD_MONTHS: Record<Period, number> = { month: 1, quarter: 3, year: 12 };

export interface PeriodMetrics {
  hires: number;
  /** Hire-weighted average days to fill. */
  avgDaysToFill: number | null;
  /** The same figures for the period before, to show the direction. */
  previousHires: number | null;
  previousAvgDaysToFill: number | null;
}

function summarize(months: MonthlyStat[]) {
  const hires = months.reduce((s, m) => s + m.hires, 0);
  const avg = hires ? Math.round(months.reduce((s, m) => s + m.avgDaysToFill * m.hires, 0) / hires) : null;
  return { hires, avg };
}

export function periodMetrics(history: MonthlyStat[], period: Period): PeriodMetrics {
  const n = PERIOD_MONTHS[period];
  const current = summarize(history.slice(-n));
  const before = history.length >= n * 2 ? summarize(history.slice(-n * 2, -n)) : null;
  return { hires: current.hires, avgDaysToFill: current.avg, previousHires: before?.hires ?? null, previousAvgDaysToFill: before?.avg ?? null };
}

export interface TeamMetrics {
  openReqs: number;
  /** Overdue onboarding tasks plus overdue team compliance items. */
  overdueAll: number;
  openings: number;
  offerAcceptance: number | null;
  startingSoon: number;
  overdueTasks: number;
  overdueCompliance: number;
  funnel: PipelineCounts;
}

export function teamMetrics(doc: TeamDoc, today: string): TeamMetrics {
  const open = doc.requisitions.filter((r) => r.status === "open");
  const accepted = doc.requisitions.reduce((s, r) => s + r.offersAccepted, 0);
  const declined = doc.requisitions.reduce((s, r) => s + r.offersDeclined, 0);
  const progress = doc.hires.map((h) => hireProgress(h, today));
  const funnel = pipelineCounts(doc.candidates, open.map((r) => r.id));
  const overdueTeam = doc.compliance.filter((c) => dueStatus(c.dueDate, today, !!c.doneAt) === "overdue").length;
  return {
    openReqs: open.length,
    overdueAll: progress.reduce((s, p) => s + p.overdue, 0) + overdueTeam,
    openings: open.reduce((s, r) => s + openings(r), 0),
    offerAcceptance: accepted + declined ? Math.round((accepted / (accepted + declined)) * 100) : null,
    startingSoon: progress.filter((p) => p.startsIn >= 0 && p.startsIn <= 14).length,
    overdueTasks: progress.reduce((s, p) => s + p.overdue, 0),
    overdueCompliance: progress.reduce((s, p) => s + p.overdueCompliance, 0) + overdueTeam,
    funnel,
  };
}

// ---------------------------------------------------------------------------
// Metric charts
// ---------------------------------------------------------------------------

export type OpenHealth = Exclude<ReqHealth, "filled">;

/** Open positions (headcount still to fill) on requisitions that aren't filled, by health. */
export function openingsByHealth(doc: TeamDoc, today: string): Record<OpenHealth, number> {
  const out: Record<OpenHealth, number> = { overdue: 0, "at-risk": 0, "on-track": 0, "on-hold": 0 };
  for (const s of hiringNeeds(doc, today)) if (s.health !== "filled") out[s.health] += openings(s.req);
  return out;
}

export type TaskBucket = "overdue" | "this-week" | "later" | "done";

/** Every onboarding task in view, by where it stands: overdue, due within 7 days, due later or done. */
export function taskBuckets(doc: TeamDoc, today: string): Record<TaskBucket, number> {
  const out: Record<TaskBucket, number> = { overdue: 0, "this-week": 0, later: 0, done: 0 };
  for (const h of doc.hires)
    for (const t of h.tasks) {
      const s = dueStatus(t.dueDate, today, !!t.doneAt);
      out[s === "today" || s === "soon" ? "this-week" : s] += 1;
    }
  return out;
}

/** Offers accepted and declined across the requisitions in view. */
export function offerTotals(doc: TeamDoc): { accepted: number; declined: number } {
  return {
    accepted: doc.requisitions.reduce((n, r) => n + r.offersAccepted, 0),
    declined: doc.requisitions.reduce((n, r) => n + r.offersDeclined, 0),
  };
}

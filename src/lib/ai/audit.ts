import { addDays, differenceInCalendarDays, format, startOfDay } from "date-fns";
import { daysQuiet, isOpen, isStale, parseDue, resumeStats, stageGroupOf } from "@/lib/derive";
import { NEXT_MOVE_LABELS, STAGE_IDS, type C3Document, type Opportunity } from "@/lib/schema";
import type { Op } from "@/lib/ai/tools/write";

/**
 * Pipeline audit: plain rules over the person's own data. No AI and no
 * network. Each issue says why it was flagged and offers a fix that goes
 * through the same approval card as Ask C3.
 */

export const AUDIT_RULES = [
  "no-next-action",
  "overdue",
  "stale",
  "interview-no-prep",
  "no-resume",
  "duplicate",
  "hold-past-resume",
  "offer-no-comp",
] as const;
export type AuditRule = (typeof AUDIT_RULES)[number];

export const SEVERITIES = ["high", "medium", "low"] as const;
export type Severity = (typeof SEVERITIES)[number];
export const SEVERITY_LABELS: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };

export type AuditFix = { kind: "proposal"; label: string; ops: Op[] } | { kind: "link"; label: string; href: string };

export interface AuditIssue {
  /** Stable across runs: rule plus record. */
  id: string;
  rule: AuditRule;
  severity: Severity;
  title: string;
  /** One line on why it was flagged. */
  why: string;
  opportunityId: string;
  fix: AuditFix;
  /** Stale items can ask the assistant for a follow-up draft. */
  draftable?: boolean;
  /** The data the rule looked at, for "Why am I seeing this?". */
  evidence: string[];
}

const ymd = (d: Date) => format(d, "yyyy-MM-dd");
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Applied / Submitted or any later stage. */
function appliedOrLater(doc: C3Document, o: Opportunity): boolean {
  const g = stageGroupOf(doc, o);
  if (g === "placed") return true;
  if (g !== "active") return false;
  const active = doc.workspace.stageConfig.stages.filter((s) => s.group === "active");
  const applied = active.findIndex((s) => s.id === STAGE_IDS.applied);
  return applied !== -1 && active.findIndex((s) => s.id === o.stageId) >= applied;
}

const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 1));
const normCompany = (s: string) => s.toLowerCase().replace(/\b(inc|llc|ltd|corp|corporation|co|company)\b\.?/g, "").replace(/[^a-z0-9]/g, "");

/** Same role in other words: one title contains the other, or most of their words match. */
export function similarTitles(a: string, b: string): boolean {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (x === y || x.includes(y) || y.includes(x)) return true;
  const wa = words(a);
  const wb = words(b);
  const shared = [...wa].filter((w) => wb.has(w)).length;
  return shared / Math.max(wa.size, wb.size, 1) >= 0.6;
}

export function runAudit(doc: C3Document, now: Date): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const today = startOfDay(now);
  const open = doc.opportunities.filter((o) => isOpen(doc, o));

  for (const o of open) {
    const name = o.company;
    // 1. Your move, but no next step written down. ("none" cards are never flagged here or as stale.)
    if (o.ballInCourt === "me" && !o.onHold && !o.nextAction?.trim()) {
      issues.push({
        id: `no-next-action:${o.id}`,
        rule: "no-next-action",
        severity: "medium",
        title: `${name}: your move, with no next step`,
        why: "It's your move, but no next action is set, so it won't show a due date anywhere.",
        opportunityId: o.id,
        fix: { kind: "proposal", label: "Set a Next Action", ops: [{ kind: "set_next_action", opportunityId: o.id, nextAction: `Reply to ${name}`, due: ymd(addDays(today, 1)) }] },
        evidence: [`Next Move: ${NEXT_MOVE_LABELS.me}`, "Next action: none"],
      });
    }
    // 2. Next action past its due date.
    if (o.nextActionDue && !o.onHold && parseDue(o.nextActionDue) < today) {
      const late = differenceInCalendarDays(today, parseDue(o.nextActionDue));
      issues.push({
        id: `overdue:${o.id}`,
        rule: "overdue",
        severity: "high",
        title: `${name}: next action overdue`,
        why: `"${o.nextAction ?? "Next action"}" was due ${plural(late, "day")} ago.`,
        opportunityId: o.id,
        fix: { kind: "proposal", label: "Reschedule", ops: [{ kind: "set_next_action", opportunityId: o.id, nextAction: o.nextAction ?? `Follow up with ${name}`, due: ymd(addDays(today, 2)) }] },
        evidence: [`Due: ${o.nextActionDue}`, `Today: ${ymd(today)}`],
      });
    }
    // 3. Waiting on them, and nothing has happened for a while.
    if (o.ballInCourt === "them" && !o.onHold && isStale(doc, o, now)) {
      const quiet = daysQuiet(doc, o, now);
      issues.push({
        id: `stale:${o.id}`,
        rule: "stale",
        severity: "medium",
        title: `${name}: gone quiet`,
        why: `Waiting on them with no activity for ${plural(quiet, "day")}, past your ${plural(doc.workspace.settings.staleAfterDays, "day")} threshold.`,
        opportunityId: o.id,
        fix: {
          kind: "proposal",
          label: "Plan a Follow-Up",
          ops: [
            { kind: "set_next_action", opportunityId: o.id, nextAction: `Send a follow-up to ${name}`, due: ymd(today) },
            { kind: "set_ball_in_court", opportunityId: o.id, ballInCourt: "me" },
          ],
        },
        draftable: true,
        evidence: [`Next Move: ${NEXT_MOVE_LABELS.them}`, `Days without activity: ${quiet}`, `Threshold: ${doc.workspace.settings.staleAfterDays} days`],
      });
    }
    // 5. Applied or later, but which resume went out isn't recorded.
    if (appliedOrLater(doc, o) && !o.resumeVersionId) {
      const best = [...doc.resumeVersions].sort((a, b) => (resumeStats(doc, b.id).rate ?? -1) - (resumeStats(doc, a.id).rate ?? -1) || Date.parse(b.createdDate) - Date.parse(a.createdDate))[0];
      issues.push({
        id: `no-resume:${o.id}`,
        rule: "no-resume",
        severity: "low",
        title: `${name}: no resume version tagged`,
        why: "You've applied, but the resume you sent isn't recorded, so resume response rates leave this one out.",
        opportunityId: o.id,
        fix: best
          ? { kind: "proposal", label: "Tag a Resume", ops: [{ kind: "set_resume", opportunityId: o.id, resumeVersionId: best.id }] }
          : { kind: "link", label: "Add a Resume Version", href: "/resumes/" },
        evidence: ["Stage: Applied / Submitted or later", "Resume version: none"],
      });
    }
    // 7. Paused, and the date to pick it back up has passed.
    if (o.onHold && o.onHoldResumeDate && parseDue(o.onHoldResumeDate) < today) {
      issues.push({
        id: `hold-past-resume:${o.id}`,
        rule: "hold-past-resume",
        severity: "medium",
        title: `${name}: on hold past its resume date`,
        why: `You planned to pick this back up on ${format(parseDue(o.onHoldResumeDate), "MMM d")}.`,
        opportunityId: o.id,
        fix: { kind: "proposal", label: "Take Off Hold", ops: [{ kind: "toggle_on_hold", opportunityId: o.id, onHold: false }] },
        evidence: ["On hold: yes", `Resume on: ${o.onHoldResumeDate}`],
      });
    }
    // 8. An offer with no package written down.
    if (o.stageId === STAGE_IDS.offer && !o.comp) {
      issues.push({
        id: `offer-no-comp:${o.id}`,
        rule: "offer-no-comp",
        severity: "high",
        title: `${name}: offer with no comp recorded`,
        why: "Record the package so you can compare it with your current pay and other offers before you answer.",
        opportunityId: o.id,
        fix: { kind: "link", label: "Add the Offer Details", href: `/opportunity/?id=${o.id}` },
        evidence: ["Stage: Offer", "Comp package: none"],
      });
    }
  }

  // 4. Interview within 48 hours and no prep notes.
  const soon = now.getTime() + 48 * 3_600_000;
  for (const iv of doc.interviews) {
    const start = Date.parse(iv.start);
    if (start < now.getTime() || start > soon || iv.prepNotes?.trim()) continue;
    const o = doc.opportunities.find((x) => x.id === iv.opportunityId);
    if (!o) continue;
    const round = o.interviewRounds.find((r) => r.id === iv.roundId)?.name;
    issues.push({
      id: `interview-no-prep:${iv.id}`,
      rule: "interview-no-prep",
      severity: "high",
      title: `${o.company}: interview soon with no prep notes`,
      why: `${round ? `${round} round` : "Interview"} ${format(new Date(start), "EEE MMM d 'at' h:mm a")}, and no prep notes are saved.`,
      opportunityId: o.id,
      fix: {
        kind: "proposal",
        label: "Start Prep Notes",
        ops: [
          {
            kind: "save_prep_notes",
            interviewId: iv.id,
            prepNotes: `Why ${o.company}:\nStories to tell:\nQuestions to ask:\n`,
          },
        ],
      },
      evidence: [`Interview: ${iv.start}`, "Within the next 48 hours", "Prep notes: none"],
    });
  }

  // 6. Likely duplicates: same company, similar role, both still open.
  const byCompany = new Map<string, Opportunity[]>();
  for (const o of open) {
    const k = normCompany(o.company);
    byCompany.set(k, [...(byCompany.get(k) ?? []), o]);
  }
  for (const group of byCompany.values()) {
    const sorted = [...group].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length; j++) {
        const [older, newer] = [sorted[i], sorted[j]];
        if (!similarTitles(older.roleTitle, newer.roleTitle)) continue;
        issues.push({
          id: `duplicate:${newer.id}`,
          rule: "duplicate",
          severity: "medium",
          title: `${newer.company}: possible duplicate`,
          why: `"${newer.roleTitle}" looks like the same role as "${older.roleTitle}", added earlier. Two records split its history.`,
          opportunityId: newer.id,
          fix: { kind: "proposal", label: "Close the Newer One", ops: [{ kind: "move_stage", opportunityId: newer.id, stageId: STAGE_IDS.closed, closedReason: "Other" }] },
          evidence: [`Same company: ${newer.company}`, `Roles: "${older.roleTitle}" and "${newer.roleTitle}"`],
        });
      }
    }
  }

  const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity] || a.title.localeCompare(b.title));
}

export function countBySeverity(issues: AuditIssue[]): Record<Severity, number> {
  const out: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
  for (const i of issues) out[i.severity]++;
  return out;
}

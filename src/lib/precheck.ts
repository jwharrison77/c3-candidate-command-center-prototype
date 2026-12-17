import { formatDateTimeWithZone } from "@/lib/derive";
import { STAGE_IDS, type C3Document, type Opportunity } from "@/lib/schema";
import type { Severity } from "@/lib/ai/audit";
import { offerBase } from "@/lib/offers";

/**
 * The pre-check before a big move, like a payroll preview: warnings worked
 * out in code. It only appears when there's something to warn about, so it
 * never becomes a dialog people click through without reading.
 */

export const PRECHECK_STAGES = new Set<string>([STAGE_IDS.offerAccepted, STAGE_IDS.closed, STAGE_IDS.rejected]);

export interface PrecheckWarning {
  id: string;
  severity: Severity;
  title: string;
  why: string;
  fix: { label: string; href: string };
}

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
const list = (items: string[]) => (items.length <= 2 ? items.join(" and ") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

export function precheck(doc: C3Document, opp: Opportunity, targetStageId: string, now: Date): PrecheckWarning[] {
  if (!PRECHECK_STAGES.has(targetStageId) || opp.stageId === targetStageId) return [];
  const page = `/opportunity/?id=${opp.id}`;
  const out: PrecheckWarning[] = [];

  if (targetStageId === STAGE_IDS.offerAccepted) {
    const base = offerBase(opp.comp);
    const walkAway = doc.workspace.settings.pay?.walkAwayBase;
    if (base !== undefined && walkAway !== undefined && opp.comp?.rateType === "salary" && base < walkAway) {
      out.push({
        id: "below-walk-away",
        severity: "high",
        title: "Offer base is below your walk-away number",
        why: `The base is ${money(base)}, ${money(walkAway - base)} below the walk-away of ${money(walkAway)} you set.`,
        fix: { label: "Review Compensation", href: `${page}#comp-${opp.id}` },
      });
    }

    const others = doc.opportunities.filter((o) => o.id !== opp.id && !o.onHold && (o.stageId === STAGE_IDS.offer || o.stageId === STAGE_IDS.interviewing));
    if (others.length) {
      const offers = others.filter((o) => o.stageId === STAGE_IDS.offer).map((o) => o.company);
      const interviewing = others.filter((o) => o.stageId === STAGE_IDS.interviewing).map((o) => o.company);
      const parts = [offers.length ? `an offer from ${list(offers)}` : "", interviewing.length ? `interviews with ${list(interviewing)}` : ""].filter(Boolean);
      out.push({
        id: "other-active",
        severity: offers.length ? "high" : "medium",
        title: `${others.length} other ${others.length === 1 ? "opportunity is" : "opportunities are"} still in Offer or Interviewing`,
        why: `You have ${parts.join(" and ")}. Once you accept, let them know so nobody is left waiting.`,
        fix: { label: "Open Pipeline", href: "/pipeline/" },
      });
    }

    const missing = [
      offerBase(opp.comp) === undefined ? "base pay" : "",
      opp.comp?.bonus || opp.comp?.bonusTargetPercent !== undefined ? "" : "bonus",
      opp.comp?.pto || opp.comp?.paidTimeOffDays !== undefined ? "" : "PTO",
    ].filter(Boolean);
    if (missing.length) {
      out.push({
        id: "comp-missing",
        severity: "low",
        title: "The offer is missing comp details",
        why: `No ${list(missing)} recorded. Getting them in writing now makes later questions easier. You'll add the start date next.`,
        fix: { label: "Add Comp Details", href: `${page}#comp-${opp.id}` },
      });
    }
  }

  // Only "me" has an open step; "none" is treated like "them".
  if (opp.ballInCourt === "me" && (opp.nextAction || opp.nextActionDue)) {
    out.push({
      id: "your-move",
      severity: "medium",
      title: "You still have a next step open here",
      why: opp.nextAction
        ? `Your next action is "${opp.nextAction}". Finish it or clear it so it doesn't linger on Today.`
        : "It's your move. Finish or clear the next step so it doesn't linger on Today.",
      fix: { label: "Review Next Action", href: `${page}#details-${opp.id}` },
    });
  }

  if (targetStageId === STAGE_IDS.closed || targetStageId === STAGE_IDS.rejected) {
    const upcoming = doc.interviews
      .filter((i) => i.opportunityId === opp.id && Date.parse(i.start) >= now.getTime())
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
    if (upcoming.length) {
      out.push({
        id: "interviews-scheduled",
        severity: "high",
        title: `${upcoming.length} upcoming ${upcoming.length === 1 ? "interview is" : "interviews are"} still scheduled`,
        why: `The next is ${formatDateTimeWithZone(new Date(upcoming[0].start))}. Cancel it with the employer, then remove it here.`,
        fix: { label: "Review Interviews", href: `${page}#interviews-${opp.id}` },
      });
    }
  }

  const rank = { high: 0, medium: 1, low: 2 } as const;
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

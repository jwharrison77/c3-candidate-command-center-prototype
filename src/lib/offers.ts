import { STAGE_IDS, type C3Document, type CompPackage, type Opportunity, type PayProfile } from "@/lib/schema";
import { findStage } from "@/lib/derive";

/**
 * Offers in code: what changed between comp versions, and how an offer
 * compares with the posted range, the person's benchmarks, and their own
 * target and walk-away. AI may word a diff; it never computes one.
 */

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

// ---------------------------------------------------------------------------
// Comp versions and "What changed?"
// ---------------------------------------------------------------------------

type CompKey = keyof CompPackage;
type Kind = "money" | "number" | "percent" | "text" | "days" | "months" | "hours" | "bool";

/** The comp fields a diff reports, in display order. */
const COMP_FIELDS: { key: CompKey; label: string; kind: Kind }[] = [
  { key: "rateType", label: "Rate Type", kind: "text" },
  { key: "baseMin", label: "Base Minimum", kind: "money" },
  { key: "baseMax", label: "Base Maximum", kind: "money" },
  { key: "bonus", label: "Bonus", kind: "text" },
  { key: "bonusTargetPercent", label: "Target Bonus", kind: "percent" },
  { key: "equity", label: "Equity", kind: "text" },
  { key: "pto", label: "PTO", kind: "text" },
  { key: "paidTimeOffDays", label: "Paid Time Off", kind: "days" },
  { key: "paidHolidays", label: "Paid Holidays", kind: "days" },
  { key: "retirementMatchPercent", label: "Retirement Match", kind: "percent" },
  { key: "benefitsValue", label: "Benefits Value", kind: "money" },
  { key: "benefitsOffered", label: "Benefits Offered", kind: "bool" },
  { key: "benefitsNotes", label: "Benefits Notes", kind: "text" },
  { key: "hoursPerWeek", label: "Hours per Week", kind: "hours" },
  { key: "contractMonths", label: "Contract Length", kind: "months" },
  { key: "employmentType", label: "Employment Type", kind: "text" },
  { key: "postedRange", label: "Posted Range", kind: "text" },
  { key: "source", label: "Where This Came From", kind: "text" },
];

const RATE_LABELS: Record<string, string> = { salary: "Salary", hourly: "Hourly", contract: "Contract" };
const EMPLOYMENT_LABELS: Record<string, string> = { w2: "W-2 employee", "1099": "1099 contractor", c2c: "Corp-to-corp" };

function show(value: unknown, kind: Kind, key: CompKey): string {
  if (value === undefined || value === null || value === "") return "Not set";
  if (key === "rateType") return RATE_LABELS[String(value)] ?? String(value);
  if (key === "employmentType") return EMPLOYMENT_LABELS[String(value)] ?? String(value);
  const n = Number(value);
  switch (kind) {
    case "money":
      return money(n);
    case "percent":
      return `${n}%`;
    case "days":
      return `${n} ${n === 1 ? "day" : "days"}`;
    case "months":
      return `${n} ${n === 1 ? "month" : "months"}`;
    case "hours":
      return `${n} hours`;
    case "bool":
      return value ? "Yes" : "No";
    default:
      return String(value);
  }
}

function difference(before: unknown, after: unknown, kind: Kind): string {
  if (typeof before !== "number" || typeof after !== "number") return before === undefined ? "Added" : after === undefined ? "Removed" : "Changed";
  const d = after - before;
  const sign = d > 0 ? "+" : d < 0 ? "-" : "";
  const abs = Math.abs(d);
  const pct = before ? ` (${sign}${Math.round((abs / before) * 1000) / 10}%)` : "";
  switch (kind) {
    case "money":
      return `${sign}${money(abs)}${pct}`;
    case "percent":
      return `${sign}${abs} percentage points`;
    case "days":
      return `${sign}${abs} ${abs === 1 ? "day" : "days"}`;
    case "months":
      return `${sign}${abs} ${abs === 1 ? "month" : "months"}`;
    default:
      return `${sign}${abs}`;
  }
}

export interface CompDiffRow {
  field: string;
  before: string;
  after: string;
  difference: string;
}

export function compChanged(a: CompPackage | undefined, b: CompPackage | undefined): boolean {
  if (!a && !b) return false;
  if (!a || !b) return true;
  return COMP_FIELDS.some(({ key }) => (a[key] ?? null) !== (b[key] ?? null));
}

/** Field, before, after and difference for every comp field that changed. */
export function compDiff(before: CompPackage | null | undefined, after: CompPackage | null | undefined): CompDiffRow[] {
  return COMP_FIELDS.filter(({ key }) => (before?.[key] ?? null) !== (after?.[key] ?? null)).map(({ key, label, kind }) => ({
    field: label,
    before: show(before?.[key], kind, key),
    after: show(after?.[key], kind, key),
    difference: difference(before?.[key], after?.[key], kind),
  }));
}

/** The latest change: the most recent saved version against the comp now. */
export function latestChange(opp: Opportunity): { at: string; rows: CompDiffRow[] } | null {
  const last = opp.compHistory?.at(-1);
  if (!last) return null;
  return { at: last.at, rows: compDiff(last.previous, opp.comp) };
}

// ---------------------------------------------------------------------------
// Pay fairness check (code only)
// ---------------------------------------------------------------------------

/** Read "$150k to $190k", "$150,000 - $190,000" or "$45/hr to $55/hr" as numbers. */
export function parseMoneyRange(text: string | undefined): { min: number; max: number } | null {
  if (!text) return null;
  const nums = [...text.matchAll(/\$?\s*(\d[\d,]*(?:\.\d+)?)\s*([kK]\b)?/g)]
    .map((m) => Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!nums.length) return null;
  const [a, b = a] = nums;
  return { min: Math.min(a, b), max: Math.max(a, b) };
}

/** Stages where an offer exists: Offer, and everything in the placed group. */
export function hasOfferStage(doc: C3Document, opp: Opportunity): boolean {
  if (opp.stageId === STAGE_IDS.offer) return true;
  return findStage(doc, opp.stageId)?.group === "placed";
}

/** The offer's base: the base minimum, or the maximum when only that is set. */
export const offerBase = (comp: CompPackage | undefined) => comp?.baseMin ?? comp?.baseMax;

export type Standing = "below" | "within" | "above" | "meets";

export interface FairnessLine {
  /** What the offer is compared with. */
  against: "posted" | "benchmarks" | "target" | "walkAway";
  standing: Standing;
  /** "Below posted range by $6,000". */
  text: string;
  /** Range or point compared with. */
  min: number;
  max: number;
}

export interface FairnessResult {
  base: number;
  rateType: CompPackage["rateType"];
  lines: FairnessLine[];
  /** Comparisons C3 couldn't make, and why. */
  missing: string[];
}

function compareRange(base: number, min: number, max: number, name: string, against: FairnessLine["against"]): FairnessLine {
  if (base < min) return { against, standing: "below", text: `Below ${name} by ${money(min - base)}`, min, max };
  if (base > max) return { against, standing: "above", text: `Above ${name} by ${money(base - max)}`, min, max };
  return { against, standing: "within", text: `Within ${name}`, min, max };
}

/**
 * Compare an offer's base with the posted range, the person's recorded
 * benchmarks, and their target and walk-away. Null when there's no offer
 * stage or no base pay to compare.
 */
export function payFairness(doc: C3Document, opp: Opportunity): FairnessResult | null {
  if (!hasOfferStage(doc, opp)) return null;
  const base = offerBase(opp.comp);
  if (base === undefined || !opp.comp) return null;
  const lines: FairnessLine[] = [];
  const missing: string[] = [];

  const posted = parseMoneyRange(opp.comp.postedRange);
  if (posted) lines.push(compareRange(base, posted.min, posted.max, "posted range", "posted"));
  else missing.push("No posted range recorded.");

  const marks = opp.benchmarks ?? [];
  if (marks.length) {
    const min = Math.min(...marks.map((b) => b.min));
    const max = Math.max(...marks.map((b) => b.max ?? b.min));
    lines.push(compareRange(base, min, max, "your benchmarks", "benchmarks"));
  } else missing.push("No benchmarks recorded.");

  const pay: PayProfile | undefined = doc.workspace.settings.pay;
  // Targets are yearly salary numbers, so they only apply to salaried offers.
  if (opp.comp.rateType === "salary") {
    if (pay?.targetBase !== undefined) {
      const t = pay.targetBase;
      lines.push(
        base >= t
          ? { against: "target", standing: "meets", text: base === t ? "Meets your target" : `Above your target by ${money(base - t)}`, min: t, max: t }
          : { against: "target", standing: "below", text: `Below your target by ${money(t - base)}`, min: t, max: t },
      );
    } else missing.push("No target set.");
    if (pay?.walkAwayBase !== undefined) {
      const w = pay.walkAwayBase;
      lines.push(
        base >= w
          ? {
              against: "walkAway",
              standing: "above",
              text: base === w ? "At your walk-away number" : `Above your walk-away by ${money(base - w)}`,
              min: w,
              max: w,
            }
          : { against: "walkAway", standing: "below", text: `Below your walk-away by ${money(w - base)}`, min: w, max: w },
      );
    } else missing.push("No walk-away number set.");
  }
  return { base, rateType: opp.comp.rateType, lines, missing };
}

/**
 * Agency mode: compare placements for the same role across candidates.
 * TODO(agency): implement once agency workspaces store candidates and
 * requisitions. Code paths only, no UI yet.
 */
export function comparePlacementsByRole(_doc: C3Document, _roleTitle: string): { opportunityId: string; base: number; result: FairnessResult }[] {
  void _doc;
  void _roleTitle;
  return [];
}

import { format } from "date-fns";
import { compSummary } from "@/lib/derive";
import { EMPLOYMENT_LABELS, OVERTIME_RULE_SPECS, assumptionsFrom, compInputs, computePay, currentInput, type PayBreakdown } from "@/lib/pay";
import type { C3Document, CompPackage, CurrentPay, Opportunity } from "@/lib/schema";

/**
 * A prompt for the AI assistant the person already uses, to fill the gaps C3
 * can't: market pay ranges (national, state, metro) and income tax by state.
 * C3 sends nothing itself; the prompt only goes where the person pastes it.
 */

const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

function termsText(c: Partial<Omit<CompPackage, "rateType">> & Partial<Omit<CurrentPay, "rateType">>): string[] {
  const out: string[] = [];
  out.push(`Employment type: ${c.employmentType ? EMPLOYMENT_LABELS[c.employmentType] : "not stated"}`);
  if (c.exempt !== undefined) out.push(`Overtime: ${c.exempt ? "exempt (no overtime)" : "non-exempt (overtime paid)"}`);
  if (c.overtimeRule) out.push(`Overtime rule: hours ${OVERTIME_RULE_SPECS[c.overtimeRule].summary}`);
  if (c.hoursPerWeek !== undefined) out.push(`Hours a week: ${c.hoursPerWeek}`);
  if (c.daysPerWeek !== undefined) out.push(`Workdays a week: ${c.daysPerWeek}`);
  if (c.paidHolidays !== undefined) out.push(`Paid holidays: ${c.paidHolidays}`);
  if (c.paidTimeOffDays !== undefined) out.push(`Paid vacation days: ${c.paidTimeOffDays}`);
  if (c.benefitsOffered !== undefined) out.push(`Benefits offered: ${c.benefitsOffered ? "yes" : "no"}`);
  if (c.benefitsValue !== undefined) out.push(`Employer-paid benefits: ${money(c.benefitsValue)} a year`);
  if (c.retirementMatchPercent) out.push(`Retirement match: ${c.retirementMatchPercent}%`);
  if (c.bonusTargetPercent) out.push(`Target bonus: ${c.bonusTargetPercent}%`);
  if (c.bonus) out.push(`Bonus notes: ${c.bonus}`);
  if (c.equity) out.push(`Equity: ${c.equity}`);
  if (c.benefitsNotes) out.push(`Benefits notes: ${c.benefitsNotes}`);
  if (c.pto) out.push(`Time off notes: ${c.pto}`);
  if (c.postedRange) out.push(`Posted range: ${c.postedRange}`);
  return out;
}

const estimate = (b: PayBreakdown | null) =>
  b ? `C3 estimate before income tax: ${money(b.totalValue)} a year, ${money(b.effectiveHourly)} per hour worked` : null;

function opportunityBlock(o: Opportunity, doc: C3Document): string {
  const a = assumptionsFrom(doc.workspace.settings.pay);
  const inputs = compInputs(o.comp);
  const low = inputs ? computePay(inputs.low, a) : null;
  const lines = [
    `### ${o.company}: ${o.roleTitle}`,
    `- Location: ${o.location ?? "not stated"}${o.workMode ? ` (${o.workMode})` : ""}`,
    `- Pay as posted: ${compSummary(o.comp) ?? "not stated"}`,
    ...(o.comp ? termsText(o.comp).map((t) => `- ${t}`) : []),
  ];
  const est = estimate(low?.ok ? low.breakdown : null);
  if (est) lines.push(`- ${est}`);
  if (o.notes) lines.push(`- Notes: ${o.notes}`);
  return lines.join("\n");
}

export function buildPayPrompt(doc: C3Document, opportunities: Opportunity[], now: Date = new Date()): string {
  const profile = doc.workspace.settings.pay;
  const a = assumptionsFrom(profile);
  const current = profile?.current;
  const currentResult = current ? computePay(currentInput(current), a) : null;

  const currentBlock = current
    ? [
        `- ${current.label ? `${current.label}: ` : ""}${money(current.amount)} ${current.rateType === "salary" ? "a year" : "an hour"}`,
        ...termsText(current).map((t) => `- ${t}`),
        ...(currentResult?.ok ? [`- ${estimate(currentResult.breakdown)}`] : []),
      ].join("\n")
    : "- Not entered";

  const subject = opportunities.length === 1 ? "this opportunity" : "these opportunities";

  return `I'm comparing job offers and want help understanding the pay. Please answer in plain English, show your math, and say clearly where you're unsure.

Today is ${format(now, "MMMM d, yyyy")}. I live in ${profile?.homeLocation || "(location not given, ask me)"}.

## My current or most recent pay
${currentBlock}

## My assumptions
- Days off I take in a year (holidays plus vacation): ${a.daysOffPerYear}
- Cost to cover my own health insurance when a job doesn't: ${a.healthCoverageCost ? `${money(a.healthCoverageCost)} a year` : "nothing, I'm covered elsewhere"}

## ${opportunities.length === 1 ? "The opportunity" : "The opportunities"}
${opportunities.map((o) => opportunityBlock(o, doc)).join("\n\n")}

## What I'd like
1. Market pay for ${subject}: typical ranges nationally, in the state, and in the metro area where the work is. Name your sources and how recent they are. If you can't look things up, say so and give your best estimate with that caveat.
2. Where the posted pay sits against those ranges, and against my current pay.
3. If the employment type, overtime status or benefits aren't clear, what each likely arrangement (W-2 with benefits, W-2 without benefits, 1099 or C2C, exempt or non-exempt) would mean for me, the overtime rules in the state where the work is done (some count hours over a daily limit, not only over 40 a week), and the questions I should ask the recruiter to find out.
4. Income tax: an estimate of take-home pay for each, including federal, state and local income tax for where I live and where the work is (note if those states differ or tax each other), and how W-2 and 1099 differ for taxes, including self-employment tax and deductions.
5. What's worth negotiating, given the above.

These are rough estimates to help me decide. Point out anything that needs a tax professional.`;
}

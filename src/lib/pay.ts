import type { CompPackage, CurrentPay, EmploymentType, OvertimeRule, PayProfile } from "@/lib/schema";

/**
 * Compare Pay: turns a posted salary, hourly rate or contract total into a
 * comparable yearly value, so offers with different terms (W-2 or 1099,
 * benefits or not, paid time off or not, exempt or not) can be compared with
 * each other and with the person's current pay.
 *
 * These are pre-income-tax estimates for comparison, not tax advice. Income
 * tax depends on state and household and is left to the AI prompt. Anything
 * the person hasn't stated is filled with a default and listed in `assumed`,
 * so the UI can label it.
 *
 * Constants (US, simplified):
 * - A year has 260 weekdays. A 40 hour week is 2,080 hours a year.
 * - W-2 employees pay 7.65% FICA and the employer pays the other 7.65%.
 *   Self-employed people (1099, and usually C2C) pay both halves: 15.3% on
 *   92.35% of earnings, about 14.13%. The extra cost versus W-2 is about 6.48%
 *   of pay. The Social Security part stops at the yearly wage base, which this
 *   ignores; the deduction for half of self-employment tax is also ignored.
 * - Non-exempt W-2 employees get 1.5x pay for hours over 40 a week. Some
 *   states also pay overtime past a daily limit, and California pays double
 *   time past 12 hours a day (see OVERTIME_RULE_SPECS). Hours are assumed to
 *   be spread evenly across the workdays. Contractors are assumed to bill
 *   extra hours at their normal rate.
 */

export const WEEKDAYS_PER_YEAR = 260;
export const EMPLOYEE_FICA_RATE = 0.0765;
export const SELF_EMPLOYMENT_TAX_RATE = 0.153 * 0.9235;
export const EXTRA_SELF_EMPLOYMENT_RATE = SELF_EMPLOYMENT_TAX_RATE - EMPLOYEE_FICA_RATE;
export const DEFAULT_HOURS_PER_WEEK = 40;
/** Typical for a US salaried W-2 role. Hourly and contract roles default to none. */
export const DEFAULT_SALARIED_PAID_HOLIDAYS = 10;
export const DEFAULT_SALARIED_PTO_DAYS = 10;

export const EMPLOYMENT_LABELS: Record<EmploymentType, string> = {
  w2: "W-2 employee",
  "1099": "1099 contractor",
  c2c: "Corp-to-corp (C2C)",
};

export const DEFAULT_DAYS_PER_WEEK = 5;

interface OvertimeRuleSpec {
  label: string;
  /** Sentence-case summary, read after "overtime for hours". */
  summary: string;
  /** Hours a day after which 1.5x applies, or null for no daily limit. */
  daily: number | null;
  /** Hours a day after which 2x applies, or null for none. */
  double: number | null;
  /** A seventh straight workday pays 1.5x for its first 8 hours and 2x after. */
  seventhDay: boolean;
}

/**
 * Overtime rules, simplified. Every rule also pays 1.5x for straight-time
 * hours past 40 a week. Rules vary by state and have exceptions, so the UI
 * says to check the rules where the work is done.
 */
export const OVERTIME_RULE_SPECS: Record<OvertimeRule, OvertimeRuleSpec> = {
  weekly: { label: "Over 40 Hours a Week (Federal)", summary: "over 40 a week", daily: null, double: null, seventhDay: false },
  "daily-8": { label: "Over 8 Hours a Day or 40 a Week (Such as Alaska)", summary: "over 8 a day or 40 a week", daily: 8, double: null, seventhDay: false },
  california: { label: "California: Over 8 a Day, Double After 12", summary: "over 8 a day or 40 a week, and double time over 12 a day", daily: 8, double: 12, seventhDay: true },
  "california-4x10": { label: "California 4×10 Schedule: Over 10 a Day, Double After 12", summary: "over 10 a day or 40 a week, and double time over 12 a day", daily: 10, double: 12, seventhDay: true },
  "daily-12": { label: "Over 12 Hours a Day or 40 a Week (Such as Colorado)", summary: "over 12 a day or 40 a week", daily: 12, double: null, seventhDay: false },
};

export interface OvertimeHours {
  /** Weekly hours at the normal rate, at 1.5x and at 2x. */
  straight: number;
  overtime: number;
  double: number;
}

/** Split a week's hours into straight time, overtime and double time under a rule. */
export function splitHours(hoursPerWeek: number, daysPerWeek: number, rule: OvertimeRule): OvertimeHours {
  const spec = OVERTIME_RULE_SPECS[rule];
  const days = Math.min(7, Math.max(1, Math.round(daysPerWeek)));
  const perDay = hoursPerWeek / days;
  const dailyLimit = spec.daily ?? Infinity;
  const doubleLimit = spec.double ?? Infinity;
  let straight = 0;
  let overtime = 0;
  let double = 0;
  for (let day = 1; day <= days; day++) {
    if (spec.seventhDay && day === 7) {
      overtime += Math.min(perDay, 8);
      double += Math.max(0, perDay - 8);
      continue;
    }
    straight += Math.min(perDay, dailyLimit);
    overtime += Math.max(0, Math.min(perDay, doubleLimit) - dailyLimit);
    double += Math.max(0, perDay - doubleLimit);
  }
  if (straight > 40) {
    overtime += straight - 40;
    straight = 40;
  }
  return { straight: round(straight), overtime: round(overtime), double: round(double) };
}

/** True when a non-exempt W-2 employee on these terms would earn overtime. */
export function hasOvertime(input: Pick<PayInput, "hoursPerWeek" | "daysPerWeek" | "overtimeRule">): boolean {
  const h = splitHours(input.hoursPerWeek ?? DEFAULT_HOURS_PER_WEEK, input.daysPerWeek ?? DEFAULT_DAYS_PER_WEEK, input.overtimeRule ?? "weekly");
  return h.overtime + h.double > 0;
}

const hoursText = (n: number) => `${round(n)} ${n === 1 ? "hour" : "hours"}`;

export type PayRateType = "salary" | "hourly" | "contract";

/** One pay figure plus the terms that decide what it's worth. */
export interface PayInput {
  rateType: PayRateType;
  /** Per year (salary), per hour (hourly) or the whole contract (contract). */
  amount: number;
  contractMonths?: number;
  employmentType?: EmploymentType;
  exempt?: boolean;
  hoursPerWeek?: number;
  daysPerWeek?: number;
  overtimeRule?: OvertimeRule;
  paidHolidays?: number;
  paidTimeOffDays?: number;
  benefitsOffered?: boolean;
  benefitsValue?: number;
  retirementMatchPercent?: number;
  bonusTargetPercent?: number;
}

export type PayAssumptions = Pick<PayProfile, "daysOffPerYear" | "healthCoverageCost">;

export const DEFAULT_PAY_ASSUMPTIONS: PayAssumptions = { daysOffPerYear: 20, healthCoverageCost: 0 };

export type PayLineKey =
  | "base"
  | "paidTimeOff"
  | "overtime"
  | "bonus"
  | "retirementMatch"
  | "benefits"
  | "selfEmploymentTax"
  | "coverageCost";

export interface PayLine {
  key: PayLineKey;
  label: string;
  amount: number;
  detail: string;
}

export interface PayBreakdown {
  employmentType: EmploymentType;
  exempt: boolean;
  hoursPerWeek: number;
  daysPerWeek: number;
  overtimeRule: OvertimeRule;
  benefitsOffered: boolean;
  /** Days off the person takes, and how many of those are paid. */
  daysOff: number;
  paidDaysOff: number;
  lines: PayLine[];
  /** Pay in hand before tax: base, paid time off, overtime and bonus. */
  cashPay: number;
  /** Cash pay plus benefits, minus the extra costs of the arrangement. */
  totalValue: number;
  hoursWorked: number;
  /** Total value per hour actually worked. */
  effectiveHourly: number;
  /** Human-readable list of the defaults used because a detail wasn't given. */
  assumed: string[];
}

export type PayResult = { ok: true; breakdown: PayBreakdown } | { ok: false; reason: string };

const round = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

/** Compute the yearly breakdown for one pay figure. */
export function computePay(input: PayInput, assumptions: PayAssumptions = DEFAULT_PAY_ASSUMPTIONS): PayResult {
  const assumed: string[] = [];
  let rateType = input.rateType;
  let amount = input.amount;

  if (!(amount >= 0) || !Number.isFinite(amount)) return { ok: false, reason: "The pay amount isn't a number." };
  if (rateType === "contract") {
    if (!input.contractMonths) {
      return { ok: false, reason: "Add the contract length in months under Compensation to compare a contract total per year." };
    }
    // A contract total is spread over its length and treated like a yearly figure.
    amount = (amount / input.contractMonths) * 12;
    rateType = "salary";
  }

  const employmentType = input.employmentType ?? "w2";
  if (!input.employmentType) assumed.push("W-2 employee (not stated)");
  const contractor = employmentType !== "w2";

  const hoursPerWeek = input.hoursPerWeek ?? DEFAULT_HOURS_PER_WEEK;
  if (input.hoursPerWeek === undefined) assumed.push(`${DEFAULT_HOURS_PER_WEEK} hours a week`);

  const daysPerWeek = input.daysPerWeek ?? DEFAULT_DAYS_PER_WEEK;
  const overtimeRule = input.overtimeRule ?? "weekly";
  const split = splitHours(hoursPerWeek, daysPerWeek, overtimeRule);
  const overtimePossible = split.overtime + split.double > 0;

  const salaried = rateType === "salary";
  const exempt = contractor ? true : (input.exempt ?? salaried);
  if (!contractor && input.exempt === undefined && overtimePossible) {
    assumed.push(salaried ? "Exempt from overtime (typical for salary)" : "Paid overtime (typical for hourly)");
  }
  const paysOvertime = !contractor && !exempt && overtimePossible;
  if (paysOvertime && input.overtimeRule === undefined) assumed.push("Overtime after 40 hours a week (federal rule)");
  if (paysOvertime && input.daysPerWeek === undefined && OVERTIME_RULE_SPECS[overtimeRule].daily !== null) {
    assumed.push(`${DEFAULT_DAYS_PER_WEEK} workdays a week`);
  }
  const overtimeDetail = (rate: string) =>
    [
      split.overtime ? `${hoursText(split.overtime)} a week at 1.5 times` : null,
      split.double ? `${hoursText(split.double)} a week at 2 times` : null,
    ]
      .filter(Boolean)
      .join(" and ") + ` ${rate}`;

  const defaultPaid = salaried && !contractor;
  const paidHolidays = contractor ? 0 : (input.paidHolidays ?? (defaultPaid ? DEFAULT_SALARIED_PAID_HOLIDAYS : 0));
  const paidTimeOffDays = contractor ? 0 : (input.paidTimeOffDays ?? (defaultPaid ? DEFAULT_SALARIED_PTO_DAYS : 0));
  if (!contractor && input.paidHolidays === undefined) assumed.push(`${paidHolidays} paid holidays`);
  if (!contractor && input.paidTimeOffDays === undefined) assumed.push(`${paidTimeOffDays} paid vacation days`);

  const daysOff = Math.min(assumptions.daysOffPerYear, WEEKDAYS_PER_YEAR);
  const paidDaysOff = Math.min(daysOff, paidHolidays + paidTimeOffDays);
  const workDays = WEEKDAYS_PER_YEAR - daysOff;
  const weeksWorked = workDays / 5;
  const hoursWorked = workDays * (hoursPerWeek / 5);

  const benefitsOffered = contractor ? false : (input.benefitsOffered ?? true);
  if (!contractor && input.benefitsOffered === undefined) assumed.push("Benefits offered (not stated)");

  const lines: PayLine[] = [];
  let basePay: number;

  if (salaried) {
    basePay = amount;
    lines.push({ key: "base", label: "Base salary", amount: round(amount), detail: "Covers paid holidays and vacation" });
    if (paysOvertime) {
      // The salary is taken to pay for up to 40 hours a week at straight time.
      // Overtime hours inside those 40 (from a daily limit) only add the premium.
      const hourly = amount / (DEFAULT_HOURS_PER_WEEK * 52);
      const coveredOvertimeHours = Math.min(hoursPerWeek, 40) - split.straight;
      const ot = hourly * (1.5 * split.overtime + 2 * split.double - coveredOvertimeHours) * weeksWorked;
      lines.push({
        key: "overtime",
        label: "Overtime",
        amount: round(ot),
        detail:
          overtimeDetail(`${money(round(hourly))} an hour`) +
          (coveredOvertimeHours > 0 ? `, less the straight pay your salary already covers for ${hoursText(coveredOvertimeHours)}` : ""),
      });
    }
  } else {
    const straightHoursPerWeek = paysOvertime ? split.straight : hoursPerWeek;
    basePay = amount * straightHoursPerWeek * weeksWorked;
    lines.push({
      key: "base",
      label: "Pay for hours worked",
      amount: round(basePay),
      detail: `${money(amount)} an hour, ${round(straightHoursPerWeek)} hours a week, ${workDays} working days`,
    });
    const ptoPay = amount * (Math.min(hoursPerWeek, 40) / daysPerWeek) * paidDaysOff;
    lines.push({
      key: "paidTimeOff",
      label: "Paid time off",
      amount: round(ptoPay),
      detail: paidDaysOff
        ? `${paidDaysOff} of your ${daysOff} days off are paid`
        : daysOff
          ? `None of your ${daysOff} days off are paid`
          : "You take no days off",
    });
    basePay += ptoPay;
    if (paysOvertime) {
      lines.push({
        key: "overtime",
        label: "Overtime",
        amount: round(amount * (1.5 * split.overtime + 2 * split.double) * weeksWorked),
        detail: overtimeDetail("the rate"),
      });
    }
  }

  if (input.bonusTargetPercent) {
    lines.push({
      key: "bonus",
      label: "Target bonus",
      amount: round((basePay * input.bonusTargetPercent) / 100),
      detail: `${input.bonusTargetPercent}% of base pay, if paid in full`,
    });
  }

  const cashPay = lines.reduce((sum, l) => sum + l.amount, 0);

  if (!contractor && input.retirementMatchPercent) {
    lines.push({
      key: "retirementMatch",
      label: "Retirement match",
      amount: round((basePay * input.retirementMatchPercent) / 100),
      detail: `${input.retirementMatchPercent}% of base pay, if you contribute enough to get it`,
    });
  }

  if (benefitsOffered) {
    if (input.benefitsValue === undefined) assumed.push("Benefits value not entered");
    lines.push({
      key: "benefits",
      label: "Employer-paid benefits",
      amount: round(input.benefitsValue ?? 0),
      detail: input.benefitsValue === undefined ? "Add what the employer pays toward benefits you'd use" : "What the employer pays toward benefits you'd use",
    });
  } else if (assumptions.healthCoverageCost > 0) {
    lines.push({
      key: "coverageCost",
      label: "Health coverage you'd pay for",
      amount: round(-assumptions.healthCoverageCost),
      detail: "No benefits, so you'd cover this yourself",
    });
  }

  if (contractor) {
    lines.push({
      key: "selfEmploymentTax",
      label: "Extra self-employment tax",
      amount: round(-cashPay * EXTRA_SELF_EMPLOYMENT_RATE),
      detail: "You'd pay the employer's half of Social Security and Medicare too, about 6.5% of pay",
    });
  }

  const totalValue = round(lines.reduce((sum, l) => sum + l.amount, 0));
  return {
    ok: true,
    breakdown: {
      employmentType,
      exempt,
      hoursPerWeek,
      daysPerWeek,
      overtimeRule,
      benefitsOffered,
      daysOff,
      paidDaysOff,
      lines,
      cashPay: round(cashPay),
      totalValue,
      hoursWorked: round(hoursWorked),
      effectiveHourly: hoursWorked ? round(totalValue / hoursWorked) : 0,
      assumed,
    },
  };
}

// ---------------------------------------------------------------------------
// Adapters
// ---------------------------------------------------------------------------

const terms = (c: Partial<CompPackage | CurrentPay>) => ({
  employmentType: c.employmentType,
  exempt: c.exempt,
  hoursPerWeek: c.hoursPerWeek,
  daysPerWeek: c.daysPerWeek,
  overtimeRule: c.overtimeRule,
  paidHolidays: c.paidHolidays,
  paidTimeOffDays: c.paidTimeOffDays,
  benefitsOffered: c.benefitsOffered,
  benefitsValue: c.benefitsValue,
  retirementMatchPercent: c.retirementMatchPercent,
  bonusTargetPercent: c.bonusTargetPercent,
});

/** Low and high inputs for an opportunity's comp, or null when it has no number. */
export function compInputs(comp: CompPackage | undefined): { low: PayInput; high: PayInput } | null {
  if (!comp) return null;
  const low = comp.baseMin ?? comp.baseMax;
  const high = comp.baseMax ?? comp.baseMin;
  if (low === undefined || high === undefined) return null;
  const base = { rateType: comp.rateType, contractMonths: comp.contractMonths, ...terms(comp) };
  return { low: { ...base, amount: low }, high: { ...base, amount: high } };
}

export function currentInput(current: CurrentPay): PayInput {
  return { rateType: current.rateType, amount: current.amount, ...terms(current) };
}

export function assumptionsFrom(profile: PayProfile | undefined): PayAssumptions {
  return {
    daysOffPerYear: profile?.daysOffPerYear ?? DEFAULT_PAY_ASSUMPTIONS.daysOffPerYear,
    healthCoverageCost: profile?.healthCoverageCost ?? DEFAULT_PAY_ASSUMPTIONS.healthCoverageCost,
  };
}

// ---------------------------------------------------------------------------
// Comparisons
// ---------------------------------------------------------------------------

export interface Difference {
  amount: number;
  percent: number;
  direction: "higher" | "lower" | "same";
}

export function difference(value: number, baseline: number): Difference {
  const amount = round(value - baseline);
  const percent = baseline ? round((amount / baseline) * 100) : 0;
  // Within $500 a year counts as the same: the inputs aren't that precise.
  const direction = Math.abs(amount) < 500 ? "same" : amount > 0 ? "higher" : "lower";
  return { amount, percent, direction };
}

/**
 * The hourly rate (or salary) needed under the given terms to reach `target`
 * total value. Value is linear in the rate, so two points solve it.
 */
export function rateToMatch(input: Omit<PayInput, "amount">, target: number, assumptions: PayAssumptions): number | null {
  const at = (amount: number) => {
    const r = computePay({ ...input, amount }, assumptions);
    return r.ok ? r.breakdown.totalValue : null;
  };
  const zero = at(0);
  const unit = input.rateType === "hourly" ? at(1) : at(1000);
  if (zero === null || unit === null || unit === zero) return null;
  const perUnit = input.rateType === "hourly" ? unit - zero : (unit - zero) / 1000;
  const needed = (target - zero) / perUnit;
  return needed > 0 ? round(needed) : 0;
}

export interface Scenario {
  id: string;
  label: string;
  description: string;
  input: PayInput;
}

/**
 * The same pay figure under each arrangement it might turn out to be, for
 * when a posting is unclear about W-2 versus 1099, benefits, or overtime.
 */
export function scenariosFor(input: PayInput): Scenario[] {
  const list: Scenario[] = [
    {
      id: "w2-benefits",
      label: "W-2 with benefits",
      description: "Employer withholds tax, pays half of Social Security and Medicare, and offers benefits",
      input: { ...input, employmentType: "w2", benefitsOffered: true },
    },
    {
      id: "w2-no-benefits",
      label: "W-2 without benefits",
      description: "Common with staffing agencies: tax withheld, but no benefits or paid time off",
      input: { ...input, employmentType: "w2", benefitsOffered: false, benefitsValue: 0, paidHolidays: input.paidHolidays ?? 0, paidTimeOffDays: input.paidTimeOffDays ?? 0 },
    },
    {
      id: "1099",
      label: "1099 or C2C",
      description: "You're self-employed: no benefits or paid time off, and you pay both halves of Social Security and Medicare",
      input: { ...input, employmentType: "1099" },
    },
  ];
  if (input.rateType === "salary" && hasOvertime(input)) {
    list.push({
      id: "non-exempt",
      label: "W-2, paid overtime",
      description: `Non-exempt: overtime at 1.5 times for hours ${OVERTIME_RULE_SPECS[input.overtimeRule ?? "weekly"].summary}`,
      input: { ...input, employmentType: "w2", exempt: false },
    });
  }
  return list;
}

/** Which scenario the stated (or assumed) terms match, if any. */
export function matchingScenario(input: PayInput): string {
  const type = input.employmentType ?? "w2";
  if (type !== "w2") return "1099";
  if (input.rateType === "salary" && input.exempt === false && hasOvertime(input)) return "non-exempt";
  return input.benefitsOffered === false ? "w2-no-benefits" : "w2-benefits";
}

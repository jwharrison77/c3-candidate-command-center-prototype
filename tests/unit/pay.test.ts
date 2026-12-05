import { describe, expect, it } from "vitest";
import {
  EXTRA_SELF_EMPLOYMENT_RATE,
  compInputs,
  computePay,
  difference,
  hasOvertime,
  splitHours,
  matchingScenario,
  rateToMatch,
  scenariosFor,
  type PayInput,
} from "@/lib/pay";

const A = { daysOffPerYear: 20, healthCoverageCost: 0 };

function total(input: PayInput, assumptions = A) {
  const r = computePay(input, assumptions);
  if (!r.ok) throw new Error(r.reason);
  return r.breakdown;
}
const line = (b: ReturnType<typeof total>, key: string) => b.lines.find((l) => l.key === key)?.amount;

describe("computePay", () => {
  it("values a salary with stated assumptions", () => {
    const b = total({ rateType: "salary", amount: 100_000 });
    expect(b.totalValue).toBe(100_000);
    expect(b.hoursWorked).toBe(1920); // 240 working days x 8 hours
    expect(b.effectiveHourly).toBe(52.08);
    expect(b.paidDaysOff).toBe(20); // 10 holidays + 10 vacation, assumed
    expect(b.assumed).toEqual(
      expect.arrayContaining(["W-2 employee (not stated)", "40 hours a week", "10 paid holidays", "10 paid vacation days", "Benefits value not entered"]),
    );
  });

  it("pays hourly W-2 work only for days worked unless time off is paid", () => {
    const noPto = total({ rateType: "hourly", amount: 72, employmentType: "w2", benefitsOffered: false });
    expect(line(noPto, "base")).toBe(138_240); // 72 x 40 x 48 weeks
    expect(line(noPto, "paidTimeOff")).toBe(0);
    expect(noPto.totalValue).toBe(138_240);

    const holidays = total({ rateType: "hourly", amount: 72, employmentType: "w2", benefitsOffered: false, paidHolidays: 10 });
    expect(line(holidays, "paidTimeOff")).toBe(5760); // 72 x 8 x 10
    expect(holidays.totalValue).toBe(144_000);
  });

  it("charges 1099 work the extra self-employment tax and no benefits", () => {
    const b = total({ rateType: "hourly", amount: 72, employmentType: "1099", paidHolidays: 10, benefitsValue: 9000 });
    expect(line(b, "paidTimeOff")).toBe(0);
    expect(line(b, "benefits")).toBeUndefined();
    expect(line(b, "selfEmploymentTax")).toBe(-Math.round(138_240 * EXTRA_SELF_EMPLOYMENT_RATE * 100) / 100);
    expect(b.totalValue).toBeCloseTo(138_240 * (1 - EXTRA_SELF_EMPLOYMENT_RATE), 1);
    expect(EXTRA_SELF_EMPLOYMENT_RATE).toBeCloseTo(0.0648, 4);
  });

  it("subtracts health coverage you'd buy yourself when there are no benefits", () => {
    const b = total({ rateType: "hourly", amount: 50, employmentType: "w2", benefitsOffered: false }, { daysOffPerYear: 20, healthCoverageCost: 7200 });
    expect(line(b, "coverageCost")).toBe(-7200);
    expect(b.totalValue).toBe(50 * 40 * 48 - 7200);
  });

  it("pays overtime to non-exempt employees only", () => {
    const hourly = total({ rateType: "hourly", amount: 72, employmentType: "w2", hoursPerWeek: 50 });
    expect(line(hourly, "overtime")).toBe(51_840); // 72 x 1.5 x 10 x 48
    const exemptSalary = total({ rateType: "salary", amount: 104_000, hoursPerWeek: 45 });
    expect(line(exemptSalary, "overtime")).toBeUndefined();
    expect(exemptSalary.assumed).toContain("Exempt from overtime (typical for salary)");
    const nonExempt = total({ rateType: "salary", amount: 104_000, hoursPerWeek: 45, exempt: false });
    expect(line(nonExempt, "overtime")).toBe(18_000); // $50/hr x 1.5 x 5 x 48
    const contractor = total({ rateType: "hourly", amount: 72, employmentType: "1099", hoursPerWeek: 50 });
    expect(line(contractor, "overtime")).toBeUndefined();
    expect(line(contractor, "base")).toBe(72 * 50 * 48);
  });

  it("adds bonus and retirement match, and annualizes a contract total", () => {
    const b = total({ rateType: "salary", amount: 100_000, bonusTargetPercent: 10, retirementMatchPercent: 4, benefitsValue: 8000 });
    expect(b.cashPay).toBe(110_000);
    expect(b.totalValue).toBe(122_000);
    const contract = total({ rateType: "contract", amount: 60_000, contractMonths: 6 });
    expect(line(contract, "base")).toBe(120_000);
    expect(computePay({ rateType: "contract", amount: 60_000 })).toEqual({ ok: false, reason: expect.stringMatching(/contract length/) });
  });
});

describe("overtime rules", () => {
  it("splits a week's hours under each rule", () => {
    // Federal: only hours over 40 a week.
    expect(splitHours(50, 5, "weekly")).toEqual({ straight: 40, overtime: 10, double: 0 });
    expect(splitHours(40, 4, "weekly")).toEqual({ straight: 40, overtime: 0, double: 0 });
    // Daily 8: four 10 hour days are 8 hours of overtime even at 40 a week.
    expect(splitHours(40, 4, "daily-8")).toEqual({ straight: 32, overtime: 8, double: 0 });
    // California: 13 hour days pay 4 hours at 1.5x and 1 at 2x each day.
    expect(splitHours(39, 3, "california")).toEqual({ straight: 24, overtime: 12, double: 3 });
    // California seventh straight day: first 8 hours at 1.5x, the rest at 2x.
    expect(splitHours(63, 7, "california")).toEqual({ straight: 40, overtime: 22, double: 1 }); // 6 daily + 8 over 40 a week + 8 on day 7
    // A California 4x10 schedule has no overtime at 40 hours.
    expect(splitHours(40, 4, "california-4x10")).toEqual({ straight: 40, overtime: 0, double: 0 });
    expect(splitHours(44, 4, "california-4x10")).toEqual({ straight: 40, overtime: 4, double: 0 });
    // Colorado style: over 12 a day.
    expect(splitHours(42, 3, "daily-12")).toEqual({ straight: 36, overtime: 6, double: 0 });
    expect(hasOvertime({ hoursPerWeek: 40, daysPerWeek: 4, overtimeRule: "daily-8" })).toBe(true);
    expect(hasOvertime({ hoursPerWeek: 40, daysPerWeek: 4 })).toBe(false);
  });

  it("pays hourly overtime and double time from the rule", () => {
    const b = total({ rateType: "hourly", amount: 40, employmentType: "w2", hoursPerWeek: 39, daysPerWeek: 3, overtimeRule: "california", benefitsOffered: false });
    expect(line(b, "base")).toBe(40 * 24 * 48);
    expect(line(b, "overtime")).toBe(40 * (1.5 * 12 + 2 * 3) * 48);
    expect(b.lines.find((l) => l.key === "overtime")?.detail).toBe("12 hours a week at 1.5 times and 3 hours a week at 2 times the rate");
    expect(b.assumed).not.toContain("Overtime after 40 hours a week (federal rule)");
  });

  it("adds only the premium for overtime a non-exempt salary already covers", () => {
    // 4 x 10 under a daily 8 rule: salary covers all 40 hours, 8 of them are overtime, so add 0.5x for those.
    const b = total({ rateType: "salary", amount: 104_000, exempt: false, hoursPerWeek: 40, daysPerWeek: 4, overtimeRule: "daily-8" });
    expect(line(b, "overtime")).toBe(50 * 0.5 * 8 * 48);
  });

  it("labels the federal rule and five workdays when they're assumed", () => {
    const fed = total({ rateType: "hourly", amount: 30, employmentType: "w2", hoursPerWeek: 45 });
    expect(fed.assumed).toContain("Overtime after 40 hours a week (federal rule)");
    const daily = total({ rateType: "hourly", amount: 30, employmentType: "w2", hoursPerWeek: 45, overtimeRule: "daily-8" });
    expect(daily.assumed).toContain("5 workdays a week");
    expect(line(daily, "overtime")).toBe(30 * 1.5 * 5 * 48);
  });

  it("offers the paid overtime scenario when a daily rule applies to a salary", () => {
    const ids = scenariosFor({ rateType: "salary", amount: 1, hoursPerWeek: 40, daysPerWeek: 4, overtimeRule: "daily-8" }).map((s) => s.id);
    expect(ids).toContain("non-exempt");
  });
});

describe("money input formatting", () => {
  it("tidies amounts into accounting format and leaves other text alone", async () => {
    const { formatMoneyInput } = await import("@/lib/derive");
    expect(formatMoneyInput("168000")).toBe("$168,000.00");
    expect(formatMoneyInput("$72.5")).toBe("$72.50");
    expect(formatMoneyInput(" 1,234.567 ")).toBe("$1,234.57");
    expect(formatMoneyInput("$168,000.00")).toBe("$168,000.00");
    expect(formatMoneyInput("")).toBe("");
    expect(formatMoneyInput("abc")).toBe("abc");
    expect(formatMoneyInput("-5")).toBe("-5");
  });
});

describe("comparisons", () => {
  it("finds the rate needed to match a target", () => {
    expect(rateToMatch({ rateType: "hourly", employmentType: "w2", benefitsOffered: false }, 138_240, A)).toBe(72);
    const rate1099 = rateToMatch({ rateType: "hourly", employmentType: "1099" }, 138_240, A)!;
    expect(rate1099).toBeGreaterThan(76);
    expect(rate1099).toBeLessThan(78);
    expect(rateToMatch({ rateType: "salary", employmentType: "w2", benefitsValue: 0 }, 100_000, A)).toBe(100_000);
  });

  it("describes differences, treating small gaps as the same", () => {
    expect(difference(110_000, 100_000)).toEqual({ amount: 10_000, percent: 10, direction: "higher" });
    expect(difference(95_000, 100_000)).toEqual({ amount: -5000, percent: -5, direction: "lower" });
    expect(difference(100_200, 100_000).direction).toBe("same");
  });

  it("offers W-2, no-benefits and 1099 scenarios, plus overtime for long salaried weeks", () => {
    const hourly: PayInput = { rateType: "hourly", amount: 72 };
    expect(scenariosFor(hourly).map((s) => s.id)).toEqual(["w2-benefits", "w2-no-benefits", "1099"]);
    expect(scenariosFor({ rateType: "salary", amount: 1, hoursPerWeek: 50 }).map((s) => s.id)).toContain("non-exempt");
    expect(matchingScenario(hourly)).toBe("w2-benefits");
    expect(matchingScenario({ ...hourly, employmentType: "w2", benefitsOffered: false })).toBe("w2-no-benefits");
    expect(matchingScenario({ ...hourly, employmentType: "c2c" })).toBe("1099");
  });

  it("reads low and high from an opportunity's comp", () => {
    expect(compInputs({ rateType: "hourly", baseMin: 72, baseMax: 75, employmentType: "w2" })).toEqual({
      low: expect.objectContaining({ amount: 72, employmentType: "w2" }),
      high: expect.objectContaining({ amount: 75 }),
    });
    expect(compInputs({ rateType: "salary", baseMax: 150_000 })!.low.amount).toBe(150_000);
    expect(compInputs({ rateType: "contract" })).toBeNull();
  });
});

describe("pay prompt", () => {
  it("includes current pay, assumptions and each offer's numbers, with no dashes", async () => {
    const { buildPayPrompt } = await import("@/lib/pay-prompt");
    const { buildSeed } = await import("@/lib/seed");
    const seed = buildSeed(new Date("2026-12-05T12:00:00-05:00"));
    const vantafield = seed.opportunities.find((o) => o.company === "Vantafield Security")!;
    const prompt = buildPayPrompt(seed, [vantafield], new Date("2026-12-05T12:00:00-05:00"));
    expect(prompt).toContain("I live in Denver, CO.");
    expect(prompt).toContain("Current role: $168,000 a year");
    expect(prompt).toContain("Days off I take in a year (holidays plus vacation): 22");
    expect(prompt).toContain("### Vantafield Security: Principal Product Manager");
    expect(prompt).toContain("Employment type: W-2 employee");
    expect(prompt).toMatch(/C3 estimate before income tax: \$[\d,]+ a year/);
    expect(prompt).toContain("federal, state and local income tax");
    expect(prompt).not.toMatch(/[–—]/);
  });
});

import { describe, expect, it } from "vitest";
import {
  EXTRA_SELF_EMPLOYMENT_RATE,
  compInputs,
  computePay,
  difference,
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

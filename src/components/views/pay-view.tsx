"use client";

import { useEffect, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, Equal, Pencil, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Pill } from "@/components/c3/badges";
import { CompHidden, useHideComp } from "@/components/c3/comp";
import { CopyPromptButton } from "@/components/c3/copy-prompt-button";
import { Field, MoneyInput, NativeSelect, TextInput } from "@/components/c3/field";
import { compSummary, formatMoney, formatMoneyInput, stageGroupOf } from "@/lib/derive";
import {
  EMPLOYMENT_LABELS,
  OVERTIME_RULE_SPECS,
  assumptionsFrom,
  compInputs,
  computePay,
  currentInput,
  difference,
  matchingScenario,
  rateToMatch,
  scenariosFor,
  type PayAssumptions,
  type PayBreakdown,
  type PayInput,
} from "@/lib/pay";
import { buildPayPrompt } from "@/lib/pay-prompt";
import { EMPLOYMENT_TYPES, OVERTIME_RULES, type C3Document, type CompPackage, type CurrentPay, type EmploymentType, type Opportunity, type OvertimeRule, type PayProfile } from "@/lib/schema";
import { useActions, useDoc } from "@/lib/store/context";
import { cn } from "@/lib/utils";

const cents = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
const signed = (n: number) => (n < 0 ? `minus ${formatMoney(Math.abs(n))}` : formatMoney(n));

// ---------------------------------------------------------------------------
// Pay terms form state (shared by current pay and each opportunity)
// ---------------------------------------------------------------------------

type Tri = "" | "yes" | "no";
interface TermsState {
  employmentType: "" | EmploymentType;
  exempt: Tri;
  overtimeRule: "" | OvertimeRule;
  hoursPerWeek: string;
  daysPerWeek: string;
  paidHolidays: string;
  paidTimeOffDays: string;
  benefitsOffered: Tri;
  benefitsValue: string;
  retirementMatchPercent: string;
  bonusTargetPercent: string;
}
type Terms = Pick<
  CompPackage,
  "employmentType" | "exempt" | "overtimeRule" | "hoursPerWeek" | "daysPerWeek" | "paidHolidays" | "paidTimeOffDays" | "benefitsOffered" | "benefitsValue" | "retirementMatchPercent" | "bonusTargetPercent"
>;

const str = (n: number | undefined) => (n === undefined ? "" : String(n));
const moneyStr = (n: number | undefined) => (n === undefined ? "" : formatMoneyInput(String(n)));
const tri = (b: boolean | undefined): Tri => (b === undefined ? "" : b ? "yes" : "no");
const fromTri = (t: Tri) => (t === "" ? undefined : t === "yes");

function termsState(c: Partial<Terms> | undefined): TermsState {
  return {
    employmentType: c?.employmentType ?? "",
    exempt: tri(c?.exempt),
    overtimeRule: c?.overtimeRule ?? "",
    hoursPerWeek: str(c?.hoursPerWeek),
    daysPerWeek: str(c?.daysPerWeek),
    paidHolidays: str(c?.paidHolidays),
    paidTimeOffDays: str(c?.paidTimeOffDays),
    benefitsOffered: tri(c?.benefitsOffered),
    benefitsValue: moneyStr(c?.benefitsValue),
    retirementMatchPercent: str(c?.retirementMatchPercent),
    bonusTargetPercent: str(c?.bonusTargetPercent),
  };
}

/** Parse a number field. Returns undefined for blank, or an error message. */
function parseNumber(v: string, min: number, max: number, example: string): number | undefined | { error: string } {
  const t = v.replace(/[$,%\s]/g, "");
  if (!t) return undefined;
  const n = Number(t);
  if (Number.isNaN(n) || n < min || n > max) return { error: `Enter a number from ${min} to ${max.toLocaleString("en-US")}, like ${example}.` };
  return n;
}

function readTerms(s: TermsState, errors: Record<string, string>): Terms {
  const num = (key: keyof TermsState, min: number, max: number, example: string) => {
    const r = parseNumber(s[key], min, max, example);
    if (r && typeof r === "object") {
      errors[key] = r.error;
      return undefined;
    }
    return r;
  };
  const wholeNum = (key: keyof TermsState, min: number, max: number, example: string) => {
    const n = num(key, min, max, example);
    if (n !== undefined && !Number.isInteger(n)) {
      errors[key] = `Enter a whole number from ${min} to ${max}, like ${example}.`;
      return undefined;
    }
    return n;
  };
  return {
    employmentType: s.employmentType || undefined,
    exempt: fromTri(s.exempt),
    overtimeRule: s.overtimeRule || undefined,
    hoursPerWeek: num("hoursPerWeek", 1, 100, "40"),
    daysPerWeek: wholeNum("daysPerWeek", 1, 7, "5"),
    paidHolidays: num("paidHolidays", 0, 60, "10"),
    paidTimeOffDays: num("paidTimeOffDays", 0, 120, "15"),
    benefitsOffered: fromTri(s.benefitsOffered),
    benefitsValue: num("benefitsValue", 0, 1_000_000, "9000"),
    retirementMatchPercent: num("retirementMatchPercent", 0, 100, "4"),
    bonusTargetPercent: num("bonusTargetPercent", 0, 1000, "10"),
  };
}

function TermsFields({ state, set, errors }: { state: TermsState; set: (patch: Partial<TermsState>) => void; errors: Record<string, string> }) {
  const text = (key: keyof TermsState, label: string, hint?: string) => (
    <Field label={label} hint={hint} error={errors[key]}>
      {(p) => <TextInput {...p} inputMode="decimal" value={state[key]} onChange={(e) => set({ [key]: e.target.value })} />}
    </Field>
  );
  const money = (key: keyof TermsState, label: string, hint?: string) => (
    <Field label={label} hint={hint} error={errors[key]}>
      {(p) => <MoneyInput {...p} value={state[key]} onValueChange={(v) => set({ [key]: v })} />}
    </Field>
  );
  return (
    <div className="field-grid grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
      <Field label="Employment Type">
        {(p) => (
          <NativeSelect {...p} value={state.employmentType} onChange={(e) => set({ employmentType: e.target.value as TermsState["employmentType"] })}>
            <option value="">Not Sure</option>
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {EMPLOYMENT_LABELS[t]}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field label="Overtime">
        {(p) => (
          <NativeSelect {...p} value={state.exempt} onChange={(e) => set({ exempt: e.target.value as Tri })}>
            <option value="">Not Sure</option>
            <option value="yes">Exempt (No Overtime)</option>
            <option value="no">Non-Exempt (Paid Overtime)</option>
          </NativeSelect>
        )}
      </Field>
      <Field label="Overtime Rule" hint="Used when overtime is paid. Rules vary by state, so check where the work is done">
        {(p) => (
          <NativeSelect {...p} value={state.overtimeRule} onChange={(e) => set({ overtimeRule: e.target.value as TermsState["overtimeRule"] })}>
            <option value="">Not Sure (Federal Rule)</option>
            {OVERTIME_RULES.map((r) => (
              <option key={r} value={r}>
                {OVERTIME_RULE_SPECS[r].label}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      {text("hoursPerWeek", "Hours per Week")}
      {text("daysPerWeek", "Workdays per Week", "Hours are spread evenly across these days")}
      <Field label="Benefits Offered">
        {(p) => (
          <NativeSelect {...p} value={state.benefitsOffered} onChange={(e) => set({ benefitsOffered: e.target.value as Tri })}>
            <option value="">Not Sure</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </NativeSelect>
        )}
      </Field>
      {text("paidHolidays", "Paid Holidays per Year")}
      {text("paidTimeOffDays", "Paid Vacation Days per Year")}
      {money("benefitsValue", "Employer-Paid Benefits per Year", "What the employer pays toward health and other benefits you'd use")}
      {text("retirementMatchPercent", "Retirement Match (%)")}
      {text("bonusTargetPercent", "Target Bonus (%)")}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small display pieces
// ---------------------------------------------------------------------------

function Card({ id, title, description, action, children }: { id: string; title: string; description?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border bg-card p-4 scroll-mt-24 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 id={`${id}-h`} className="text-lg font-semibold">
            {title}
          </h2>
          {description ? <div className="text-sm text-muted-foreground">{description}</div> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-0.5 rounded-lg bg-surface p-3">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums">{children}</dd>
    </div>
  );
}

function range(low: number, high: number, fmt = formatMoney) {
  return Math.round(low) === Math.round(high) ? fmt(low) : `${fmt(low)} to ${fmt(high)}`;
}

/** Status pill: never colour alone, always an icon and words. */
function VersusCurrent({ value, baseline }: { value: number; baseline: number | null }) {
  if (baseline === null) return <span className="text-sm text-muted-foreground">Add your current pay to compare</span>;
  const d = difference(value, baseline);
  if (d.direction === "same") return <Pill tone="chip" icon={Equal}>About the Same as Now</Pill>;
  const pct = `${Math.abs(d.percent).toFixed(0)}%`;
  return d.direction === "higher" ? (
    <Pill tone="win" icon={TrendingUp}>
      {formatMoney(d.amount)} More ({pct})
    </Pill>
  ) : (
    <Pill tone="stale" icon={TrendingDown}>
      {formatMoney(Math.abs(d.amount))} Less ({pct})
    </Pill>
  );
}

function Assumed({ items }: { items: string[] }) {
  if (!items.length) return null;
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-medium text-foreground">Assumed because it wasn&apos;t given:</span> {items.join(", ")}.
    </p>
  );
}

/**
 * One amount column. For a range, each cell shows the low end with "to" and
 * the high end beneath it, so the table stays narrow enough for 320px.
 */
function BreakdownTable({ low, high, caption }: { low: PayBreakdown; high?: PayBreakdown; caption: string }) {
  const showHigh = !!high && high.totalValue !== low.totalValue;
  const amount = (lowValue: number, highValue: number | undefined, fmt: (n: number) => string, strong = false) => (
    <td className={cn("py-2 pl-3 text-right tabular-nums", strong && "font-semibold")}>
      <span className="block">{fmt(lowValue)}</span>
      {showHigh && highValue !== undefined && Math.round(highValue) !== Math.round(lowValue) ? (
        <span className="block text-sm font-normal text-muted-foreground">to {fmt(highValue)}</span>
      ) : null}
    </td>
  );
  return (
    <table className="w-full text-left">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="border-b text-sm text-muted-foreground">
          <th scope="col" className="py-2 pr-3 font-medium">Item</th>
          <th scope="col" className="py-2 pl-3 text-right font-medium">{showHigh ? "Per Year, Low to High" : "Per Year"}</th>
        </tr>
      </thead>
      <tbody>
        {low.lines.map((l) => (
          <tr key={l.key} className="border-b align-top">
            <th scope="row" className="py-2 pr-3 font-normal">
              <span className="block">{l.label}</span>
              <span className="block text-sm text-muted-foreground">{l.detail}</span>
            </th>
            {amount(l.amount, high?.lines.find((h) => h.key === l.key)?.amount, signed)}
          </tr>
        ))}
        <tr className="align-top">
          <th scope="row" className="py-2 pr-3 font-semibold">Comparable yearly value</th>
          {amount(low.totalValue, high?.totalValue, formatMoney, true)}
        </tr>
        <tr className="align-top">
          <th scope="row" className="py-2 pr-3 font-normal text-muted-foreground">Per hour worked</th>
          {amount(low.effectiveHourly, high?.effectiveHourly, cents)}
        </tr>
      </tbody>
    </table>
  );
}

function ToggleButton({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <CollapsibleTrigger asChild>
      <Button variant="outline" size="lg" className="w-fit">
        <ChevronDown aria-hidden="true" className={cn("motion-safe:transition-transform", open && "rotate-180")} />
        {children}
      </Button>
    </CollapsibleTrigger>
  );
}

// ---------------------------------------------------------------------------
// Current pay
// ---------------------------------------------------------------------------

function CurrentPayCard({ profile, current }: { profile: PayProfile | undefined; current: PayBreakdown | null }) {
  const [editing, setEditing] = useState(!profile?.current);
  const c = profile?.current;
  return (
    <Card
      id="current-pay"
      title="Your current pay"
      description="Your current or most recent job. Every opportunity is compared with this."
      action={
        c && !editing ? (
          <Button variant="outline" size="lg" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            Edit Current Pay
          </Button>
        ) : null
      }
    >
      {c && current && !editing ? (
        <div className="grid gap-4">
          <dl className="grid gap-3 sm:grid-cols-3">
            <Stat label={c.label || "Pay"}>
              {formatMoney(c.amount)}
              {c.rateType === "salary" ? "/yr" : "/hr"}
            </Stat>
            <Stat label="Comparable Yearly Value">{formatMoney(current.totalValue)}</Stat>
            <Stat label="Per Hour Worked">{cents(current.effectiveHourly)}</Stat>
          </dl>
          <p className="text-sm text-muted-foreground">
            {EMPLOYMENT_LABELS[current.employmentType]}, {current.hoursPerWeek} hours a week, {current.paidDaysOff} of {current.daysOff} days off paid.
          </p>
          <Assumed items={current.assumed} />
        </div>
      ) : (
        <CurrentPayForm profile={profile} onDone={() => setEditing(false)} canCancel={!!c} />
      )}
    </Card>
  );
}

function CurrentPayForm({ profile, onDone, canCancel }: { profile: PayProfile | undefined; onDone: () => void; canCancel: boolean }) {
  const { guard } = useActions();
  const c = profile?.current;
  const [rateType, setRateType] = useState<CurrentPay["rateType"]>(c?.rateType ?? "salary");
  const [amount, setAmount] = useState(moneyStr(c?.amount));
  const [label, setLabel] = useState(c?.label ?? "");
  const [terms, setTerms] = useState(() => termsState(c));
  const [daysOff, setDaysOff] = useState(str(profile?.daysOffPerYear ?? 20));
  const [coverage, setCoverage] = useState(moneyStr(profile?.healthCoverageCost ?? 0));
  const [home, setHome] = useState(profile?.homeLocation ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const amt = parseNumber(amount, 0, 10_000_000, rateType === "salary" ? "95000" : "45");
    if (amt === undefined) next.amount = "Enter your pay, or Cancel if you'd rather not.";
    else if (typeof amt === "object") next.amount = amt.error;
    const t = readTerms(terms, next);
    const days = parseNumber(daysOff, 0, 120, "20");
    if (typeof days === "object") next.daysOff = days.error;
    const cov = parseNumber(coverage, 0, 1_000_000, "7200");
    if (typeof cov === "object") next.coverage = cov.error;
    setErrors(next);
    if (Object.keys(next).length) return;
    const pay: PayProfile = {
      current: { rateType, amount: amt as number, label: label.trim() || undefined, ...t },
      daysOffPerYear: (days as number | undefined) ?? 20,
      healthCoverageCost: (cov as number | undefined) ?? 0,
      homeLocation: home.trim() || undefined,
    };
    guard((r) => r.updateSettings({ pay }), () => "Current pay saved");
    onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-6" aria-label="Current pay">
      <div className="field-grid grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Pay Type">
          {(p) => (
            <NativeSelect {...p} value={rateType} onChange={(e) => setRateType(e.target.value as CurrentPay["rateType"])}>
              <option value="salary">Salary (per Year)</option>
              <option value="hourly">Hourly</option>
            </NativeSelect>
          )}
        </Field>
        <Field label="Pay" required error={errors.amount}>
          {(p) => <MoneyInput {...p} value={amount} onValueChange={setAmount} />}
        </Field>
        <Field label="Where" hint={'For example, "Acme (most recent)"'}>
          {(p) => <TextInput {...p} value={label} onChange={(e) => setLabel(e.target.value)} />}
        </Field>
      </div>
      <fieldset className="grid min-w-0 gap-4">
        <legend className="mb-2 font-semibold">Details of that job</legend>
        <p className="text-sm text-muted-foreground">Leave anything blank you aren&apos;t sure of. C3 shows what it assumes instead.</p>
        <TermsFields state={terms} set={(patch) => setTerms((s) => ({ ...s, ...patch }))} errors={errors} />
      </fieldset>
      <fieldset className="grid min-w-0 gap-4">
        <legend className="mb-2 font-semibold">Your assumptions</legend>
        <div className="field-grid grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Days Off You Take per Year" hint="Holidays plus vacation. Hourly and contract work usually doesn't pay for these." error={errors.daysOff}>
            {(p) => <TextInput {...p} inputMode="numeric" value={daysOff} onChange={(e) => setDaysOff(e.target.value)} />}
          </Field>
          <Field label="Your Own Health Coverage Cost per Year" hint="What you'd pay when a job has no benefits. Use 0 if you're covered elsewhere." error={errors.coverage}>
            {(p) => <MoneyInput {...p} value={coverage} onValueChange={setCoverage} />}
          </Field>
          <Field label="Where You Live" hint="City and state, used in the AI prompt for market pay and taxes">
            {(p) => <TextInput {...p} value={home} onChange={(e) => setHome(e.target.value)} />}
          </Field>
        </div>
      </fieldset>
      <div className="flex flex-wrap justify-end gap-2">
        {canCancel ? (
          <Button type="button" variant="outline" size="lg" onClick={onDone}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" size="lg">
          Save Current Pay
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Opportunities
// ---------------------------------------------------------------------------

interface Computed {
  opp: Opportunity;
  low: PayInput;
  high: PayInput;
  lowResult: PayBreakdown;
  highResult: PayBreakdown;
}

function OpportunityPay({ item, baseline, assumptions, doc, defaultOpen }: { item: Computed; baseline: number | null; assumptions: PayAssumptions; doc: C3Document; defaultOpen: boolean }) {
  const { opp, low, lowResult, highResult } = item;
  const [open, setOpen] = useState(defaultOpen);
  const [editOpen, setEditOpen] = useState(false);
  const id = `pay-${opp.id}`;
  const scenarios = scenariosFor(low);
  const matching = matchingScenario(low);

  return (
    <li id={id} className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border bg-card p-4 scroll-mt-24 md:p-5">
      <div className="grid gap-1">
        <h3 className="text-lg font-semibold">
          <Link href={`/opportunity/?id=${opp.id}`} className="underline-offset-4 hover:underline">
            {opp.company}: {opp.roleTitle}
          </Link>
        </h3>
        <p className="text-sm text-muted-foreground">
          Posted {compSummary(opp.comp)}
          {" · "}
          {opp.comp?.employmentType ? EMPLOYMENT_LABELS[opp.comp.employmentType] : "Employment type not stated"}
          {opp.location ? ` · ${opp.location}` : ""}
        </p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3">
        <Stat label="Comparable Yearly Value">{range(lowResult.totalValue, highResult.totalValue)}</Stat>
        <Stat label="Per Hour Worked">{range(lowResult.effectiveHourly, highResult.effectiveHourly, cents)}</Stat>
        <div className="grid content-start gap-1.5 rounded-lg bg-surface p-3">
          <dt className="text-sm text-muted-foreground">Compared With Now</dt>
          <dd>
            <VersusCurrent value={lowResult.totalValue} baseline={baseline} />
            {baseline !== null && highResult.totalValue !== lowResult.totalValue ? (
              <span className="mt-1 block text-sm text-muted-foreground">Using the low end of the range</span>
            ) : null}
          </dd>
        </div>
      </dl>

      <Collapsible open={open} onOpenChange={setOpen} className="grid gap-4">
        <ToggleButton open={open}>{open ? "Hide Breakdown" : "Show Breakdown"}</ToggleButton>
        <CollapsibleContent className="grid gap-6">
          <div className="grid gap-3">
            <h4 className="font-semibold">Breakdown</h4>
            <BreakdownTable low={lowResult} high={highResult} caption={`Pay breakdown for ${opp.company}`} />
            <Assumed items={lowResult.assumed} />
          </div>

          <div className="grid gap-3">
            <h4 className="font-semibold">If the details turn out different</h4>
            <p className="text-sm text-muted-foreground">
              The same {opp.comp?.rateType === "salary" ? "salary" : "pay"} under each arrangement. Useful when a posting doesn&apos;t say whether it&apos;s W-2 or 1099, includes benefits, or pays overtime.
            </p>
            <ul className="grid gap-2">
              {scenarios.map((s) => {
                const r = computePay(s.input, assumptions);
                if (!r.ok) return null;
                const isCurrent = s.id === matching;
                return (
                  <li key={s.id} className={cn("grid gap-2 rounded-lg border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center", isCurrent && "border-foreground/40 bg-surface")}>
                    <div className="grid gap-0.5">
                      <span className="font-medium">
                        {s.label}
                        {isCurrent ? <span className="font-normal text-muted-foreground"> (matches what you&apos;ve entered)</span> : null}
                      </span>
                      <span className="text-sm text-muted-foreground">{s.description}</span>
                    </div>
                    <div className="grid gap-1 sm:justify-items-end">
                      <span className="font-semibold tabular-nums">{formatMoney(r.breakdown.totalValue)}</span>
                      {baseline !== null ? <VersusCurrent value={r.breakdown.totalValue} baseline={baseline} /> : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {baseline !== null ? <RatesToMatch low={low} baseline={baseline} assumptions={assumptions} /> : null}

          <div className="grid gap-3">
            <h4 className="font-semibold">Market pay and taxes</h4>
            <p className="text-sm text-muted-foreground">
              C3 doesn&apos;t include income tax or market data. Copy a prompt with these numbers into the AI assistant you use to get national, state and local pay ranges and a take-home estimate for where you live and work.
            </p>
            <CopyPromptButton variant="outline" build={() => buildPayPrompt(doc, [opp], new Date())}>
              Ask AI About This Offer
            </CopyPromptButton>
          </div>

          <Collapsible open={editOpen} onOpenChange={setEditOpen} className="grid gap-4 border-t pt-4">
            <ToggleButton open={editOpen}>Edit Pay Details</ToggleButton>
            <CollapsibleContent>
              <OpportunityTermsForm opp={opp} onDone={() => setEditOpen(false)} />
            </CollapsibleContent>
          </Collapsible>
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

function RatesToMatch({ low, baseline, assumptions }: { low: PayInput; baseline: number; assumptions: PayAssumptions }) {
  const terms: Omit<PayInput, "amount"> & { amount?: number } = { ...low };
  delete terms.amount;
  const rows: [string, number | null, string][] =
    low.rateType === "salary"
      ? [
          ["Salary as W-2 with benefits", rateToMatch({ ...terms, rateType: "salary", employmentType: "w2", benefitsOffered: true }, baseline, assumptions), "/yr"],
          ["Hourly as W-2 without benefits", rateToMatch({ rateType: "hourly", employmentType: "w2", benefitsOffered: false, hoursPerWeek: terms.hoursPerWeek }, baseline, assumptions), "/hr"],
          ["Hourly as 1099 or C2C", rateToMatch({ rateType: "hourly", employmentType: "1099", hoursPerWeek: terms.hoursPerWeek }, baseline, assumptions), "/hr"],
        ]
      : [
          ["As W-2 with these terms", rateToMatch({ ...terms, rateType: "hourly", employmentType: terms.employmentType === "w2" || !terms.employmentType ? "w2" : terms.employmentType }, baseline, assumptions), "/hr"],
          ["As W-2 without benefits", rateToMatch({ ...terms, rateType: "hourly", employmentType: "w2", benefitsOffered: false, benefitsValue: 0 }, baseline, assumptions), "/hr"],
          ["As 1099 or C2C", rateToMatch({ ...terms, rateType: "hourly", employmentType: "1099" }, baseline, assumptions), "/hr"],
        ];
  return (
    <div className="grid gap-3">
      <h4 className="font-semibold">Pay needed to match your current pay</h4>
      <dl className="grid gap-3 sm:grid-cols-3">
        {rows.map(([label, value, suffix]) => (
          <Stat key={label} label={label}>
            {value === null ? "Not available" : `${suffix === "/hr" ? cents(value) : formatMoney(value)}${suffix}`}
          </Stat>
        ))}
      </dl>
    </div>
  );
}

function OpportunityTermsForm({ opp, onDone }: { opp: Opportunity; onDone: () => void }) {
  const { guard } = useActions();
  const [terms, setTerms] = useState(() => termsState(opp.comp));
  const [months, setMonths] = useState(str(opp.comp?.contractMonths));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const t = readTerms(terms, next);
    const m = parseNumber(months, 1, 120, "12");
    if (typeof m === "object") next.months = m.error;
    setErrors(next);
    if (Object.keys(next).length || !opp.comp) return;
    const comp: CompPackage = { ...opp.comp, ...t, contractMonths: m as number | undefined };
    guard((r) => r.setComp(opp.id, comp), () => `Pay details saved for ${opp.company}`);
    onDone();
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-5" aria-label={`Pay details for ${opp.company}`}>
      <p className="text-sm text-muted-foreground">
        Change the pay amount itself on the{" "}
        <Link href={`/opportunity/?id=${opp.id}`} className="inline-flex min-h-11 items-center font-medium text-insight underline underline-offset-4">
          opportunity page
        </Link>
        .
      </p>
      <TermsFields state={terms} set={(patch) => setTerms((s) => ({ ...s, ...patch }))} errors={errors} />
      {opp.comp?.rateType === "contract" ? (
        <Field label="Contract Length (Months)" error={errors.months} className="max-w-xs">
          {(p) => <TextInput {...p} inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value)} />}
        </Field>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" size="lg">
          Save Pay Details
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

const subscribeHash = (onChange: () => void) => {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
};

/**
 * The opportunity id in a #pay-<id> hash. Read as an external store so it's
 * picked up even when client-side navigation updates the URL after render.
 */
function usePayHash(): string | null {
  const hash = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const m = hash.match(/^#pay-(.+)$/);
  return m ? m[1] : null;
}

export function PayView() {
  const doc = useDoc();
  const hidden = useHideComp();
  // A link like /pay/#pay-<id> opens and scrolls to that opportunity.
  const hashId = usePayHash();
  const ready = !!doc;

  useEffect(() => {
    if (ready && hashId) requestAnimationFrame(() => document.getElementById(`pay-${hashId}`)?.scrollIntoView());
  }, [ready, hashId]);

  if (!doc) return null;

  const header = (
    <div className="grid gap-1">
      <h1 className="text-3xl font-semibold tracking-tight">Compare pay</h1>
      <p className="text-muted-foreground">
        What each opportunity is really worth next to your current pay, counting time off, benefits, overtime and W-2 versus 1099. Estimates before income tax, to help you compare. Not tax advice.
      </p>
    </div>
  );

  if (hidden) {
    return (
      <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-6">
        {header}
        <div className="grid gap-2 rounded-lg border bg-card p-4">
          <p className="font-medium">
            <CompHidden />
          </p>
          <p className="text-muted-foreground">Turn off Hide Comp (Shift+H) to compare pay.</p>
        </div>
      </div>
    );
  }

  const profile = doc.workspace.settings.pay;
  const assumptions = assumptionsFrom(profile);
  const currentResult = profile?.current ? computePay(currentInput(profile.current), assumptions) : null;
  const current = currentResult?.ok ? currentResult.breakdown : null;
  const baseline = current?.totalValue ?? null;

  const open = doc.opportunities.filter((o) => stageGroupOf(doc, o) !== "closed");
  const withPay: Computed[] = [];
  const needsPay: { opp: Opportunity; reason: string }[] = [];
  for (const opp of open) {
    const inputs = compInputs(opp.comp);
    if (!inputs) {
      needsPay.push({ opp, reason: "No pay amount yet" });
      continue;
    }
    const lowR = computePay(inputs.low, assumptions);
    const highR = computePay(inputs.high, assumptions);
    if (!lowR.ok || !highR.ok) {
      needsPay.push({ opp, reason: !lowR.ok ? lowR.reason : "Pay couldn't be read" });
      continue;
    }
    withPay.push({ opp, ...inputs, lowResult: lowR.breakdown, highResult: highR.breakdown });
  }
  withPay.sort((a, b) => b.lowResult.totalValue - a.lowResult.totalValue);

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-6">
      {header}

      <CurrentPayCard profile={profile} current={current} />

      <section aria-labelledby="pay-opps-h" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid gap-1">
            <h2 id="pay-opps-h" className="text-xl font-semibold tracking-tight">
              Your opportunities
            </h2>
            <p className="text-sm text-muted-foreground">Open opportunities with a pay amount, highest value first. Closed ones aren&apos;t shown.</p>
          </div>
          {withPay.length > 1 ? (
            <CopyPromptButton variant="outline" build={() => buildPayPrompt(doc, withPay.map((w) => w.opp), new Date())}>
              Ask AI to Compare All
            </CopyPromptButton>
          ) : null}
        </div>
        {withPay.length ? (
          <ul className="grid gap-4">
            {withPay.map((item) => (
              <OpportunityPay key={`${item.opp.id}${hashId === item.opp.id ? "-linked" : ""}`} item={item} baseline={baseline} assumptions={assumptions} doc={doc} defaultOpen={hashId === item.opp.id || withPay.length === 1} />
            ))}
          </ul>
        ) : (
          <div className="grid gap-2 rounded-lg border border-dashed bg-card p-4">
            <p className="font-medium">No opportunities with pay yet</p>
            <p className="text-muted-foreground">
              Comparisons appear here once an open opportunity has a pay amount. Add one in the Compensation section of an opportunity, or with Copy AI Prompt in Settings.
            </p>
          </div>
        )}
      </section>

      {needsPay.length ? (
        <Card id="needs-pay" title="Missing a pay amount" description="Select one to add its pay in the Compensation section.">
          <ul className="grid gap-1">
            {needsPay.map(({ opp, reason }) => (
              <li key={opp.id}>
                <Link href={`/opportunity/?id=${opp.id}#comp-${opp.id}`} className="inline-flex min-h-11 items-center gap-1 font-medium text-insight underline-offset-4 hover:underline">
                  {opp.company}: {opp.roleTitle}
                </Link>
                <span className="text-sm text-muted-foreground"> · {reason}</span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <HowItWorks />
    </div>
  );
}

function HowItWorks() {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="grid gap-4 rounded-lg border bg-card p-4 md:p-5">
      <ToggleButton open={open}>How this is calculated</ToggleButton>
      <CollapsibleContent className="grid gap-3">
        <ul className="grid list-disc gap-2 pl-5">
          <li>A year has 260 weekdays. Your days off come out of those; only the ones the job pays for count toward pay.</li>
          <li>Salary already covers paid holidays and vacation. Hourly and contract pay usually covers hours worked only.</li>
          <li>W-2 employees pay 7.65% for Social Security and Medicare, and the employer pays the other 7.65%. 1099 and C2C workers pay both halves, about 6.5% more of their pay.</li>
          <li>Non-exempt employees get 1.5 times pay for hours over 40 a week. With a daily overtime rule, hours over the daily limit count too, and California pays 2 times past 12 hours a day and on a seventh straight workday after 8 hours. Hours are taken as spread evenly across the workdays. Exempt employees and contractors don&apos;t get overtime.</li>
          <li>Comparable yearly value is cash pay (base, paid time off, overtime and target bonus) plus retirement match and employer-paid benefits, minus self-employment tax and any health coverage you&apos;d have to buy.</li>
          <li>Income tax isn&apos;t included because it depends on your state and household. Use Ask AI About This Offer for a take-home estimate.</li>
          <li>The Social Security wage base and the deduction for half of self-employment tax are left out, so 1099 estimates run slightly low for very high earners.</li>
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}

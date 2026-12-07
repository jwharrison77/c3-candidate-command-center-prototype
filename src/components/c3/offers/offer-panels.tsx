"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, CircleAlert, CircleCheck, GitCompareArrows, Minus, Plus, RotateCcw, Scale, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { CompHidden } from "@/components/c3/comp";
import { Field, MoneyInput, NativeSelect, TextInput } from "@/components/c3/field";
import { WhyDisclosure } from "@/components/c3/ask/ask-parts";
import { explainOfferChange } from "@/lib/ai/assist";
import { toAiError } from "@/lib/ai/client";
import { useAi } from "@/lib/ai/context";
import { formatDate, formatDateTimeWithZone, parseDue } from "@/lib/derive";
import { compDiff, payFairness, type CompDiffRow, type FairnessLine } from "@/lib/offers";
import { newId } from "@/lib/store/repository";
import { useActions, useDoc } from "@/lib/store/context";
import type { Opportunity } from "@/lib/schema";

// ---------------------------------------------------------------------------
// What changed?
// ---------------------------------------------------------------------------

export function DiffTable({ rows, caption }: { rows: CompDiffRow[]; caption: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" data-diff-table>
        <caption className="pb-2 text-left font-medium">{caption}</caption>
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Field
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              Before
            </th>
            <th scope="col" className="py-1.5 pr-3 font-medium">
              After
            </th>
            <th scope="col" className="py-1.5 font-medium">
              Difference
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field} className="border-t align-top">
              <th scope="row" className="py-1.5 pr-3 font-medium">
                {r.field}
              </th>
              <td className="tabular py-1.5 pr-3">{r.before}</td>
              <td className="tabular py-1.5 pr-3">{r.after}</td>
              <td className="tabular py-1.5">{r.difference}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** "What changed?": a code-computed diff, with an AI summary beside it when a key is set. */
export function WhatChanged({ opp }: { opp: Opportunity }) {
  const [open, setOpen] = useState(false);
  const history = opp.compHistory ?? [];
  const panelId = useId();
  if (!history.length) return null;
  return (
    <div className="grid gap-3">
      <div>
        <Button variant="outline" size="lg" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
          <GitCompareArrows aria-hidden="true" />
          What Changed?
        </Button>
      </div>
      {open ? (
        <div id={panelId}>
          <ChangePanel opp={opp} />
        </div>
      ) : null}
    </div>
  );
}

function ChangePanel({ opp }: { opp: Opportunity }) {
  const history = [...(opp.compHistory ?? [])].reverse();
  const [versionId, setVersionId] = useState(history[0].id);
  const version = history.find((v) => v.id === versionId) ?? history[0];
  const rows = compDiff(version.previous, opp.comp);
  const when = formatDateTimeWithZone(new Date(version.at));
  return (
    <section aria-label="What changed in this offer" className="grid gap-4 rounded-lg border bg-card p-4" data-what-changed>
      {history.length > 1 ? (
        <Field label="Compare With" hint="Each save that changed comp kept the values from before it." className="max-w-md">
          {(p) => (
            <NativeSelect {...p} value={versionId} onChange={(e) => setVersionId(e.target.value)}>
              {history.map((v, i) => (
                <option key={v.id} value={v.id}>
                  {i === 0 ? "Before the latest change" : "Before the change"} on {formatDateTimeWithZone(new Date(v.at))}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {rows.length ? <DiffTable rows={rows} caption={`Comp now compared with before the change on ${when}`} /> : <p>Nothing differs from that version.</p>}
        {rows.length ? <ChangeSummary key={versionId} opp={opp} rows={rows} /> : null}
      </div>
    </section>
  );
}

function ChangeSummary({ opp, rows }: { opp: Opportunity; rows: CompDiffRow[] }) {
  const ai = useAi();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ kind: "loading" } | { kind: "ready"; text: string } | { kind: "error"; message: string }>({ kind: "loading" });

  useEffect(() => {
    const t = ai.transport();
    if (!t) return;
    const controller = new AbortController();
    const prompt = `What changed in the ${opp.company} offer?`;
    explainOfferChange({ rows, transport: t, signal: controller.signal })
      .then((text) => {
        ai.addLog({ kind: "offer", prompt, tools: ["explain_offer_change"], proposals: [] });
        setState({ kind: "ready", text });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const e = toAiError(err);
        ai.addLog({ kind: "offer", prompt, tools: [], proposals: [], error: e.message });
        setState({ kind: "error", message: e.message });
      });
    return () => controller.abort();
    // One summary per attempt and version; logging shouldn't re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  if (!ai.available) return <p className="text-sm text-muted-foreground">Add an API key in Settings to get a plain-language summary beside the table.</p>;
  return (
    <div className="grid content-start gap-2" data-change-summary>
      <h4 className="font-medium">In plain language</h4>
      {state.kind === "loading" ? (
        <p role="status" className="text-sm text-muted-foreground">
          Writing a summary…
        </p>
      ) : state.kind === "error" ? (
        <div className="grid gap-2" role="alert">
          <p className="flex items-start gap-2 text-sm font-medium text-destructive">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {state.message}
          </p>
          <div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setState({ kind: "loading" });
                setAttempt((n) => n + 1);
              }}
            >
              <RotateCcw aria-hidden="true" />
              Try Again
            </Button>
          </div>
        </div>
      ) : (
        <>
          <p>{state.text}</p>
          <WhyDisclosure
            tools={[{ name: "explain_offer_change", detail: "the diff table only", ok: true }]}
            evidence={["C3 computed every number in the table", "Only the table was sent, and every number in the summary was checked against it"]}
          />
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Pay fairness check
// ---------------------------------------------------------------------------

const AGAINST_LABELS: Record<FairnessLine["against"], string> = {
  posted: "Posted range",
  benchmarks: "Your benchmarks",
  target: "Your target",
  walkAway: "Your walk-away",
};
const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);

function StandingIcon({ line }: { line: FairnessLine }) {
  if (line.standing === "below")
    return (
      <Pill tone="stale" icon={ArrowDown}>
        Below
      </Pill>
    );
  if (line.standing === "above" && (line.against === "posted" || line.against === "benchmarks"))
    return (
      <Pill tone="win" icon={ArrowUp}>
        Above
      </Pill>
    );
  if (line.standing === "within")
    return (
      <Pill tone="them" icon={Minus}>
        Within
      </Pill>
    );
  return (
    <Pill tone="win" icon={CircleCheck}>
      Meets
    </Pill>
  );
}

/** Code-only comparison of an offer's base with the ranges the person has. */
export function PayFairnessCard({ opp, hidden }: { opp: Opportunity; hidden: boolean }) {
  const doc = useDoc();
  const titleId = useId();
  if (!doc) return null;
  const result = hidden ? null : payFairness(doc, opp);
  if (!hidden && !result) return null;

  return (
    <section aria-labelledby={titleId} className="grid gap-4 rounded-lg border bg-card p-4" data-fairness>
      <h4 id={titleId} className="flex items-center gap-2 font-semibold">
        <Scale aria-hidden="true" className="size-4 text-insight" />
        Pay fairness check
      </h4>
      {hidden || !result ? (
        <p>
          <CompHidden />. Turn off Hide Comp to see how this offer compares.
        </p>
      ) : (
        <>
          <p>
            Offer base: <span className="tabular font-medium">{money(result.base)}</span>
            {result.rateType === "hourly" ? " an hour" : result.rateType === "contract" ? " for the contract" : " a year"}.
          </p>
          {result.lines.length ? (
            <RangeVisual
              base={result.base}
              lines={result.lines}
              label={`Offer of ${money(result.base)} compared with ${result.lines.map((l) => AGAINST_LABELS[l.against].toLowerCase()).join(", ")}`}
            />
          ) : null}
          <ul className="grid gap-2" aria-label="How the offer compares">
            {result.lines.map((l) => (
              <li key={l.against} className="flex flex-wrap items-center gap-2">
                <StandingIcon line={l} />
                <span className="font-medium">{l.text}</span>
                <span className="text-sm text-muted-foreground">
                  ({AGAINST_LABELS[l.against]}: {l.min === l.max ? money(l.min) : `${money(l.min)} to ${money(l.max)}`})
                </span>
              </li>
            ))}
          </ul>
          {result.missing.length ? <p className="text-sm text-muted-foreground">Not compared: {result.missing.join(" ")}</p> : null}
          <p className="text-sm text-muted-foreground">
            Calculated by C3 from the posted range, your benchmarks and the target and walk-away you set. No AI is used.
          </p>
        </>
      )}
    </section>
  );
}

/** A horizontal scale with each range and the offer marked. Repeats the text list, which is the accessible version. */
function RangeVisual({ base, lines, label }: { base: number; lines: FairnessLine[]; label: string }) {
  const values = [base, ...lines.flatMap((l) => [l.min, l.max])];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo) * 0.08 || lo * 0.05 || 1;
  const pos = (v: number) => ((v - (lo - pad)) / (hi + pad - (lo - pad))) * 100;
  return (
    <figure aria-label={label} className="grid gap-1">
      <div aria-hidden="true" className="relative grid gap-2 py-2">
        {lines.map((l) => (
          <div key={l.against} className="grid grid-cols-[7.5rem_minmax(0,1fr)] items-center gap-2 text-sm">
            <span className="text-muted-foreground">{AGAINST_LABELS[l.against]}</span>
            <div className="relative h-4 rounded bg-muted">
              {l.min === l.max ? (
                <span className="absolute top-0 h-4 w-1 -translate-x-1/2 rounded bg-chart-accent" style={{ left: `${pos(l.min)}%` }} />
              ) : (
                <span
                  className="absolute top-0 h-4 rounded border border-chart-accent bg-chart-accent/30"
                  style={{ left: `${pos(l.min)}%`, width: `${pos(l.max) - pos(l.min)}%` }}
                />
              )}
              <span className="absolute -top-1 h-6 w-0.5 -translate-x-1/2 bg-foreground" style={{ left: `${pos(base)}%` }} />
            </div>
          </div>
        ))}
        <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-2 text-sm">
          <span />
          <div className="relative h-5">
            <span className="tabular absolute -translate-x-1/2 font-medium whitespace-nowrap" style={{ left: `${Math.min(85, Math.max(15, pos(base)))}%` }}>
              Offer {money(base)}
            </span>
          </div>
        </div>
      </div>
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Benchmarks
// ---------------------------------------------------------------------------

export function BenchmarksEditor({ opp }: { opp: Opportunity }) {
  const { guard } = useActions();
  const [label, setLabel] = useState("");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const [source, setSource] = useState("");
  const [date, setDate] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const marks = opp.benchmarks ?? [];
  const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(/[$,\s]/g, "")));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const lo = num(min);
    const hi = num(max);
    if (!label.trim()) next.label = "Name the benchmark, like Senior PM, Atlanta.";
    if (lo === undefined || Number.isNaN(lo) || lo < 0) next.min = "Enter an amount, like $150,000.";
    if (hi !== undefined && (Number.isNaN(hi) || (lo !== undefined && hi < lo))) next.max = "The high end should be at least the low end.";
    if (!source.trim()) next.source = "Say where it came from, like a salary survey.";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) next.date = "Enter the date of the data.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const saved = guard(
      (r) => r.updateOpportunity(opp.id, { benchmarks: [...marks, { id: newId(), label: label.trim(), min: lo!, max: hi, source: source.trim(), date }] }),
      () => `Added benchmark ${label.trim()}`,
    );
    if (saved) {
      setLabel("");
      setMin("");
      setMax("");
      setSource("");
      setDate("");
    }
  };

  return (
    <details className="rounded-lg border p-3">
      <summary className="flex min-h-11 cursor-pointer items-center font-medium">Benchmarks ({marks.length})</summary>
      <div className="grid gap-4 pt-2">
        {marks.length ? (
          <ul className="grid gap-2">
            {marks.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-3 py-2">
                <span>
                  <span className="font-medium">{b.label}</span>:{" "}
                  <span className="tabular">{b.max !== undefined && b.max !== b.min ? `${money(b.min)} to ${money(b.max)}` : money(b.min)}</span>{" "}
                  <span className="text-sm text-muted-foreground">
                    ({b.source}, {formatDate(parseDue(b.date.slice(0, 10)))})
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() =>
                    guard(
                      (r) => r.updateOpportunity(opp.id, { benchmarks: marks.filter((x) => x.id !== b.id) }),
                      () => `Removed benchmark ${b.label}`,
                    )
                  }
                >
                  <Trash2 aria-hidden="true" />
                  Remove<span className="sr-only"> benchmark {b.label}</span>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Add market data you trust, with its source and date, to compare this offer against.</p>
        )}
        <form onSubmit={submit} noValidate className="grid gap-4" aria-label="Add a benchmark">
          <div className="field-grid grid gap-x-4 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Benchmark" required error={errors.label}>
              {(p) => <TextInput {...p} value={label} onChange={(e) => setLabel(e.target.value)} />}
            </Field>
            <Field label="Low End" required error={errors.min}>
              {(p) => <MoneyInput {...p} value={min} onValueChange={setMin} />}
            </Field>
            <Field label="High End" hint="Optional" error={errors.max}>
              {(p) => <MoneyInput {...p} value={max} onValueChange={setMax} />}
            </Field>
            <Field label="Source" required error={errors.source}>
              {(p) => <TextInput {...p} value={source} onChange={(e) => setSource(e.target.value)} />}
            </Field>
            <Field label="Date of Data" required error={errors.date}>
              {(p) => <TextInput {...p} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
            </Field>
          </div>
          <div>
            <Button type="submit" variant="outline">
              <Plus aria-hidden="true" />
              Add Benchmark
            </Button>
          </div>
        </form>
      </div>
    </details>
  );
}

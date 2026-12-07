"use client";

import { useId, useState, type FormEvent } from "react";
import Link from "next/link";
import { CircleAlert, KeyRound, RotateCcw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, TextArea } from "@/components/c3/field";
import { ApprovalCard } from "@/components/c3/ask/approval-card";
import { WhyDisclosure } from "@/components/c3/ask/ask-parts";
import { explainBenefits } from "@/lib/ai/assist";
import { toAiError } from "@/lib/ai/client";
import { useAi } from "@/lib/ai/context";
import { DEMO_BENEFITS_TEXT } from "@/lib/ai/demo-fixtures";
import type { BenefitsToolResult } from "@/lib/ai/tools";
import { NOT_IN_DOCUMENT, type BenefitsExplanation, type Opportunity } from "@/lib/schema";

export const BENEFITS_DISCLAIMER = "Not financial or medical advice. Confirm details with HR.";

/** A benefits explanation: plans, a real comparison table, questions for HR and terms. */
export function BenefitsView({ result, headingLevel = 3 }: { result: BenefitsToolResult | BenefitsExplanation; headingLevel?: 3 | 4 }) {
  const H = headingLevel === 3 ? "h3" : "h4";
  const id = useId();
  return (
    <section aria-labelledby={`${id}-t`} className="grid min-w-0 gap-4 rounded-lg border bg-card p-4" data-benefits-result>
      <H id={`${id}-t`} className="font-semibold">
        Your benefits, explained
      </H>
      <p className="flex items-start gap-2 rounded-lg bg-notice-bg p-3 text-sm text-notice-fg">
        <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        {BENEFITS_DISCLAIMER}
      </p>
      {result.plans.length ? (
        <ul className="grid gap-2">
          {result.plans.map((p) => (
            <li key={p.name}>
              <span className="font-medium">{p.name}:</span> {p.plainLanguage}
            </li>
          ))}
        </ul>
      ) : null}
      {result.comparison.fields.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="pb-2 text-left font-medium">Plan comparison, from your document</caption>
            <thead>
              <tr className="text-muted-foreground">
                <th scope="col" className="py-1.5 pr-3 font-medium">
                  Plan
                </th>
                {result.comparison.fields.map((f) => (
                  <th key={f} scope="col" className="py-1.5 pr-3 font-medium">
                    {f}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.comparison.rows.map((r) => (
                <tr key={r.plan} className="border-t">
                  <th scope="row" className="py-1.5 pr-3 font-medium">
                    {r.plan}
                  </th>
                  {result.comparison.fields.map((f, i) => {
                    const v = r.values[i] ?? NOT_IN_DOCUMENT;
                    return (
                      <td key={f} className={v === NOT_IN_DOCUMENT ? "py-1.5 pr-3 italic text-muted-foreground" : "tabular py-1.5 pr-3"}>
                        {v}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {result.questionsForHr.length ? (
        <div className="grid gap-1">
          <H className="font-medium">Questions to ask HR</H>
          <ul className="list-disc pl-5">
            {result.questionsForHr.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {result.terms.length ? (
        <div className="grid gap-1">
          <H className="font-medium">Terms explained</H>
          <dl className="grid gap-1">
            {result.terms.map((t) => (
              <div key={t.term}>
                <dt className="inline font-medium">{t.term}: </dt>
                <dd className="inline">{t.meaning}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </section>
  );
}

/** Paste a benefits summary, get it explained, then save it through the approval card. */
export function BenefitsExplainer({ opp, open, onOpenChange }: { opp: Opportunity; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Explain my benefits: {opp.company}</DialogTitle>
          <DialogDescription>
            Paste the benefits summary from your offer packet. Only this text is sent to the assistant. Figures that aren&apos;t in it show as &quot;
            {NOT_IN_DOCUMENT}&quot;.
          </DialogDescription>
        </DialogHeader>
        <ExplainerBody opp={opp} />
      </DialogContent>
    </Dialog>
  );
}

function ExplainerBody({ opp }: { opp: Opportunity }) {
  const ai = useAi();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const [state, setState] = useState<
    { kind: "idle" } | { kind: "loading" } | { kind: "done"; result: BenefitsToolResult; logId: string } | { kind: "failed"; message: string }
  >({ kind: "idle" });

  if (!ai.available) {
    return (
      <div className="grid gap-3 rounded-lg border border-dashed p-4">
        <p>The benefits explainer uses your own Anthropic API key, which stays in this browser. No key is set yet.</p>
        <div>
          <Button asChild>
            <Link href="/settings/#ai">
              <KeyRound aria-hidden="true" />
              Add a Key in Settings
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    const t = text.trim();
    if (!t) return setError("Paste the benefits summary first.");
    setError(undefined);
    const transport = ai.transport();
    if (!transport) return;
    setState({ kind: "loading" });
    try {
      const result = await explainBenefits({ text: t, transport });
      const logId = ai.addLog({
        kind: "benefits",
        prompt: `Explain benefits for ${opp.company}`,
        tools: ["benefits_explainer"],
        proposals: [{ summary: "Save the benefits explanation", outcome: "shown" }],
      });
      setState({ kind: "done", result, logId });
    } catch (err) {
      const message = toAiError(err).message;
      ai.addLog({ kind: "benefits", prompt: `Explain benefits for ${opp.company}`, tools: [], proposals: [], error: message });
      setState({ kind: "failed", message });
    }
  };

  return (
    <div className="grid gap-4">
      <form onSubmit={run} noValidate className="grid gap-3">
        <Field
          label="Benefits Summary Text"
          required
          error={error}
          hint="Plan names, premiums, deductibles, out-of-pocket maximums, 401(k) match. Leave out any personal details."
        >
          {(p) => <TextArea {...p} rows={7} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={state.kind === "loading"}>
            <Sparkles aria-hidden="true" />
            {state.kind === "loading" ? "Explaining…" : "Explain Benefits"}
          </Button>
          {ai.isDemo ? (
            <Button type="button" variant="outline" onClick={() => setText(DEMO_BENEFITS_TEXT)}>
              Use Sample Text
            </Button>
          ) : null}
        </div>
      </form>
      <p role="status" className="text-sm text-muted-foreground">
        {state.kind === "loading" ? "Reading your benefits summary…" : ""}
      </p>
      {state.kind === "failed" ? (
        <div className="grid gap-2" role="alert">
          <p className="flex items-start gap-2 font-medium text-destructive">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {state.message}
          </p>
          <div>
            <Button size="sm" variant="outline" onClick={() => void run()}>
              <RotateCcw aria-hidden="true" />
              Try Again
            </Button>
          </div>
        </div>
      ) : null}
      {state.kind === "done" ? (
        <>
          <BenefitsView result={state.result} />
          <WhyDisclosure
            tools={[{ name: "benefits_explainer", detail: "your pasted text only", ok: true }]}
            evidence={["Every figure was checked against the text you pasted", "Missing values show as Not in your document"]}
          />
          <ApprovalCard
            heading="Save to this opportunity"
            ops={[{ kind: "save_benefits", opportunityId: opp.id, explanation: state.result }]}
            onOutcome={(o) => ai.setLogOutcome(state.logId, o)}
          />
        </>
      ) : null}
    </div>
  );
}

"use client";

import type { ReactNode } from "react";
import { ExternalLink, ShieldCheck } from "lucide-react";
import { formatLongDay } from "@/components/team/parts";
import { RULES_CHECKED_AT, STATE_RULES, WORK_STATES, type RuleSource, type StateRules } from "@/lib/team/state-rules";
import { useTeam } from "@/lib/team/store";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function SourceLink({ source }: { source: RuleSource }) {
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center gap-1 text-sm font-medium underline underline-offset-4"
    >
      <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
      <span>
        {source.label}
        <span className="sr-only"> (opens in a new tab)</span>
      </span>
    </a>
  );
}

function Rule({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid content-start gap-1 border-t pt-3 first:border-t-0 first:pt-0">
      <dt className="font-semibold">{term}</dt>
      <dd className="grid gap-1">{children}</dd>
    </div>
  );
}

function StateCard({ rules, hires, reqs }: { rules: StateRules; hires: number; reqs: number }) {
  const r = rules.newHireReport;
  return (
    <li className="grid content-start gap-4 rounded-lg border bg-card p-4 md:p-5">
      <div className="grid gap-0.5">
        <h2 className="text-xl font-semibold tracking-tight">{rules.name}</h2>
        <p className="text-sm text-muted-foreground">
          In this view: {plural(hires, "new hire")} and {plural(reqs, "requisition")}
        </p>
      </div>
      <dl className="grid gap-3">
        <Rule term={`New-hire report: within ${r.days} days`}>
          <p>{r.basis}.</p>
          <SourceLink source={r.source} />
        </Rule>
        <Rule term={r.contractors.required ? "Contractors: reported too" : "Contractors: not reported"}>
          <p>{r.contractors.detail}.</p>
          {r.contractorSource ? <SourceLink source={r.contractorSource} /> : null}
        </Rule>
        <Rule term={rules.withholding ? `Withholding form: ${rules.withholding.form}` : "Withholding form: none"}>
          {rules.withholding ? (
            <>
              <p>{rules.withholding.name}, given by employees for state income tax withholding.</p>
              <SourceLink source={rules.withholding.source} />
            </>
          ) : (
            <p>No state income tax, so employees only give the federal Form W-4.</p>
          )}
        </Rule>
        {rules.atHire?.map((a) => (
          <Rule key={a.title} term="At hire">
            <p>
              {a.title}: {a.detail}.
            </p>
            <SourceLink source={a.source} />
          </Rule>
        ))}
        <Rule term={rules.training ? "Harassment prevention training: required" : "Harassment prevention training: none listed"}>
          {rules.training ? (
            <>
              <p>{rules.training.detail}.</p>
              <p className="text-sm text-muted-foreground">
                {rules.training.months
                  ? `Checklist due date: ${rules.training.months} months after the start date.`
                  : `Checklist due date: ${rules.training.days} days after the start date, as a suggestion.`}
              </p>
              <SourceLink source={rules.training.source} />
            </>
          ) : (
            <p>This demo lists no statewide training requirement for {rules.name} employers. Check local and industry rules.</p>
          )}
        </Rule>
      </dl>
    </li>
  );
}

/** Every state rule the checklists use, with its official source and when it was checked. */
export function TeamStateRulesView() {
  const { doc } = useTeam();
  if (!doc) return <p className="text-sm text-muted-foreground" role="status">Loading the Hiring Team demo…</p>;
  const states = [...WORK_STATES].sort((a, b) => STATE_RULES[a].name.localeCompare(STATE_RULES[b].name));

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="grid gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">State rules</h1>
        <p className="text-muted-foreground">
          Onboarding checklists follow the state where each person works: the withholding form, the new-hire report window, and any required training.
        </p>
      </div>
      <p className="flex items-start gap-2 rounded-lg border bg-notice-bg px-4 py-3 text-notice-fg">
        <ShieldCheck aria-hidden="true" className="mt-1 size-4 shrink-0" />
        <span>
          Checked against official state sources on {formatLongDay(RULES_CHECKED_AT)}. This demo covers {WORK_STATES.length} states. Rules change and some
          have exceptions, so confirm them before relying on them. Not legal advice.
        </span>
      </p>
      <ul className="grid gap-4 md:grid-cols-2" aria-label="States">
        {states.map((st) => (
          <StateCard
            key={st}
            rules={STATE_RULES[st]}
            hires={doc.hires.filter((h) => h.workState === st).length}
            reqs={doc.requisitions.filter((r) => r.workState === st).length}
          />
        ))}
      </ul>
    </div>
  );
}

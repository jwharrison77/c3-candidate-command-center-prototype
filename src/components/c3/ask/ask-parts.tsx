"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { Briefcase, ClipboardList, NotebookPen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApprovalCard, type ApprovalOutcome } from "@/components/c3/ask/approval-card";
import { ReportView } from "@/components/c3/ask/report-view";
import type { AssistantTurn, BriefResult, Citation, ToolCallRecord } from "@/lib/ai/agent";
import { useAi } from "@/lib/ai/context";
import { useC3 } from "@/lib/store/context";

/** Plain text with "- " lines shown as a list. The model's text is never rendered as HTML. */
export function PlainText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) blocks.push(<ul key={blocks.length} className="grid list-disc gap-1 pl-5">{list.map((l, i) => <li key={i}>{l}</li>)}</ul>);
    list = [];
  };
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (/^[-*•] /.test(t)) list.push(t.slice(2));
    else {
      flush();
      if (t) blocks.push(<p key={blocks.length}>{t}</p>);
    }
  }
  flush();
  return <div className="grid gap-2">{blocks}</div>;
}

export function CitationChips({ citations, onNavigate }: { citations: Citation[]; onNavigate?: () => void }) {
  if (!citations.length) return null;
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium text-muted-foreground">Based on</p>
      <ul className="flex flex-wrap gap-2">
        {citations.map((c) => (
          <li key={c.id}>
            <Link
              href={`/opportunity/?id=${c.id}`}
              onClick={onNavigate}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-chip-bg px-3 text-sm font-medium text-chip-fg underline-offset-2 hover:underline"
            >
              <Briefcase aria-hidden="true" className="size-4 shrink-0" />
              <span>
                <span className="sr-only">Open </span>
                {c.label}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TOOL_LABELS: Record<string, string> = {
  explain_offer_change: "Worded the change from C3's diff",
  benefits_explainer: "Explained your benefits summary",
  interview_debrief: "Summarized your interview notes",
  search_opportunities: "Searched your opportunities",
  get_opportunity: "Read an opportunity",
  list_events: "Read your activity",
  list_interviews: "Read your interviews",
  list_resume_versions: "Read your resume versions",
  get_stats: "Asked C3 for numbers",
  build_report: "Built a report (numbers by C3)",
  prep_brief: "Wrote a prep brief",
  answer: "Answered",
  move_stage: "Proposed a stage move",
  log_event: "Proposed logging activity",
  schedule_interview: "Proposed an interview",
  set_next_action: "Proposed a next action",
  set_ball_in_court: "Proposed a ball in court change",
  toggle_on_hold: "Proposed an on-hold change",
  create_opportunity: "Proposed a new opportunity",
};

/** "Why am I seeing this?": the tools and records behind a message or an audit item. */
export function WhyDisclosure({ tools, records, evidence }: { tools?: ToolCallRecord[]; records?: Citation[]; evidence?: string[] }) {
  return (
    <details className="group rounded-lg text-sm">
      <summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-insight underline-offset-2 hover:underline">Why am I seeing this?</summary>
      <div className="grid gap-2 rounded-lg bg-surface p-3">
        {tools?.length ? (
          <div className="grid gap-1">
            <p className="font-medium">Steps taken</p>
            <ol className="grid list-decimal gap-0.5 pl-5">
              {tools.map((t, i) => (
                <li key={i}>
                  {TOOL_LABELS[t.name] ?? t.name}
                  {t.detail && t.name !== "answer" && t.name !== "prep_brief" ? <span className="text-muted-foreground"> ({t.detail})</span> : null}
                  {t.ok ? null : <span className="text-muted-foreground"> (rejected by C3: invalid input)</span>}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        {evidence?.length ? (
          <div className="grid gap-1">
            <p className="font-medium">What the rule checked</p>
            <ul className="grid list-disc gap-0.5 pl-5">
              {evidence.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {records ? (
          <div className="grid gap-1">
            <p className="font-medium">Records used</p>
            {records.length ? (
              <ul className="grid list-disc gap-0.5 pl-5">
                {records.map((r) => (
                  <li key={r.id}>{r.label}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">None. This answer didn&apos;t use any of your records.</p>
            )}
          </div>
        ) : null}
        <p className="text-muted-foreground">Only the fields these steps needed were sent to the assistant. Contact emails are never sent, and comp is left out when Hide Comp is on.</p>
      </div>
    </details>
  );
}

function briefNotes(b: BriefResult): string {
  return [
    `Company snapshot\n${b.companySnapshot}`,
    `Timeline\n${b.timelineRecap.map((t) => `- ${t}`).join("\n")}`,
    b.whoYoureMeeting.length ? `Who you're meeting\n${b.whoYoureMeeting.map((p) => `- ${p.name}${p.role ? `, ${p.role}` : ""}${p.note ? `: ${p.note}` : ""}`).join("\n")}` : "",
    `Likely questions\n${b.likelyQuestions.map((q) => `- ${q}`).join("\n")}`,
    `Questions to ask\n${b.questionsToAsk.map((q) => `- ${q}`).join("\n")}`,
    b.openLoops.length ? `Open loops\n${b.openLoops.map((q) => `- ${q}`).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

function Section({ title, items }: { title: string; items: ReactNode[] }) {
  if (!items.length) return null;
  return (
    <div className="grid gap-1">
      <h4 className="font-medium">{title}</h4>
      <ul className="grid list-disc gap-1 pl-5">
        {items.map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    </div>
  );
}

export function PrepBriefCard({ brief, onOutcome }: { brief: BriefResult; onOutcome?: (o: ApprovalOutcome) => void }) {
  const [saving, setSaving] = useState(false);
  return (
    <section aria-label="Interview prep brief" className="grid gap-3 rounded-lg border bg-card p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <NotebookPen aria-hidden="true" className="size-4 text-insight" />
        Interview prep brief
      </h3>
      <div className="grid gap-1">
        <h4 className="font-medium">Company snapshot</h4>
        <p>{brief.companySnapshot}</p>
      </div>
      <Section title="Timeline recap" items={brief.timelineRecap} />
      <Section title="Who you're meeting" items={brief.whoYoureMeeting.map((p) => `${p.name}${p.role ? `, ${p.role}` : ""}${p.note ? `: ${p.note}` : ""}`)} />
      <Section title="5 likely questions for this round" items={brief.likelyQuestions} />
      <Section title="3 questions to ask" items={brief.questionsToAsk} />
      <Section title="Open loops (your move)" items={brief.openLoops} />
      {brief.openLoops.length === 0 ? <p className="text-sm text-muted-foreground">No open loops: nothing is waiting on you here.</p> : null}
      {saving && brief.interviewId ? (
        <ApprovalCard heading="Save this brief" ops={[{ kind: "save_prep_notes", interviewId: brief.interviewId, prepNotes: briefNotes(brief) }]} onOutcome={onOutcome} />
      ) : brief.interviewId ? (
        <div>
          <Button variant="outline" onClick={() => setSaving(true)}>
            <ClipboardList aria-hidden="true" />
            Save to Prep Notes
          </Button>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Schedule this interview in C3 to save the brief to its prep notes.</p>
      )}
    </section>
  );
}

export function AssistantMessage({ turn, logId, onNavigate }: { turn: AssistantTurn; logId: string; onNavigate?: () => void }) {
  const { pin, setLogOutcome } = useAi();
  const { announce } = useC3();
  const outcome = (o: ApprovalOutcome) => setLogOutcome(logId, o);
  return (
    <div className="grid gap-3">
      {turn.text ? <PlainText text={turn.text} /> : null}
      <CitationChips citations={turn.citations} onNavigate={onNavigate} />
      {turn.ops.length ? <ApprovalCard ops={turn.ops} onOutcome={outcome} /> : null}
      {turn.reports.map((r, i) => (
        <ReportView key={i} report={r} onPin={r.spec ? () => announce(pin(r.spec!) ? "Pinned to Today" : "You can pin up to 4 reports. Unpin one on Today first.") : undefined} />
      ))}
      {turn.brief ? <PrepBriefCard brief={turn.brief} onOutcome={outcome} /> : null}
      <WhyDisclosure tools={turn.toolCalls} records={turn.records} />
    </div>
  );
}

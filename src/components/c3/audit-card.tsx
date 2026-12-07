"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, CircleAlert, CircleCheck, ClipboardCopy, Info, ListChecks, PenLine, RefreshCw, TriangleAlert, Wrench, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { TextArea } from "@/components/c3/field";
import { ApprovalCard } from "@/components/c3/ask/approval-card";
import { WhyDisclosure } from "@/components/c3/ask/ask-parts";
import { draftFollowUp } from "@/lib/ai/agent";
import { SEVERITIES, SEVERITY_LABELS, countBySeverity, runAudit, type AuditIssue, type Severity } from "@/lib/ai/audit";
import { toAiError } from "@/lib/ai/client";
import { useAi } from "@/lib/ai/context";
import { useC3, useDoc } from "@/lib/store/context";

/**
 * Pipeline audit on Today. Rule-based, so it works with no key and offline.
 * Runs automatically once a day; "Run Audit" runs it again on demand. The
 * count updates as fixes are applied.
 */

export const SEVERITY_STYLE: Record<Severity, { icon: LucideIcon; tone: "stale" | "me" | "chip" }> = {
  high: { icon: TriangleAlert, tone: "stale" },
  medium: { icon: CircleAlert, tone: "me" },
  low: { icon: Info, tone: "chip" },
};

export function SeverityBadge({ severity, count }: { severity: Severity; count?: number }) {
  const s = SEVERITY_STYLE[severity];
  return (
    <Pill tone={s.tone} icon={s.icon}>
      {count !== undefined ? `${count} ${SEVERITY_LABELS[severity]}` : SEVERITY_LABELS[severity]}
    </Pill>
  );
}

export function AuditCard({ now }: { now: Date }) {
  const doc = useDoc();
  const ai = useAi();
  const { announce } = useC3();
  // Issues whose fix is open stay listed after they're resolved, so Undo stays reachable.
  const [open, setOpen] = useState<Map<string, AuditIssue>>(new Map());
  const today = format(now, "yyyy-MM-dd");

  // The daily automatic run: the first time the app is opened on a new day.
  useEffect(() => {
    if (ai.ready && ai.lastAuditDay !== today) ai.markAuditRun(new Date());
  }, [ai, today]);

  if (!doc) return null;
  const issues = runAudit(doc, now);
  const live = new Set(issues.map((i) => i.id));
  const shown = [...issues, ...[...open.values()].filter((i) => !live.has(i.id))];
  const counts = countBySeverity(issues);

  const run = () => {
    const at = new Date();
    ai.markAuditRun(at);
    const c = countBySeverity(runAudit(doc, at));
    const total = c.high + c.medium + c.low;
    announce(total ? `Audit complete: ${total} ${total === 1 ? "issue" : "issues"}, ${c.high} high, ${c.medium} medium, ${c.low} low` : "Audit complete: no issues found");
  };

  return (
    <section id="audit" aria-labelledby="audit-h" className="grid gap-4 rounded-lg border bg-card p-6 shadow-xs scroll-mt-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 id="audit-h" className="flex items-center gap-2.5 text-lg font-semibold tracking-tight">
            <span aria-hidden="true" className="inline-flex size-8 items-center justify-center rounded-lg bg-notice-bg text-insight">
              <ListChecks className="size-4" />
            </span>
            Pipeline audit
          </h2>
          <p className="text-sm text-muted-foreground">
            Simple rules over your own data, no AI. {ai.lastAuditAt ? `Last run ${format(new Date(ai.lastAuditAt), "MMM d 'at' h:mm a")}.` : ""} Runs once a day on its own.
          </p>
        </div>
        <Button variant="outline" onClick={run}>
          <RefreshCw aria-hidden="true" />
          Run Audit
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">
          {issues.length ? `${issues.length} ${issues.length === 1 ? "issue" : "issues"} to look at:` : "No issues found."}
        </p>
        {issues.length ? (
          <ul className="flex flex-wrap gap-2" aria-label="Issues by severity">
            {SEVERITIES.map((s) => (
              <li key={s}>
                <SeverityBadge severity={s} count={counts[s]} />
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {shown.length ? (
        <div className="grid gap-5">
          {SEVERITIES.map((sev) => {
            const group = shown.filter((i) => i.severity === sev);
            if (!group.length) return null;
            return (
              <div key={sev} className="grid gap-2">
                <h3 className="font-semibold">
                  {SEVERITY_LABELS[sev]} ({group.filter((i) => live.has(i.id)).length})
                </h3>
                <ul className="grid gap-3">
                  {group.map((issue) => (
                    <IssueRow
                      key={issue.id}
                      issue={issue}
                      resolved={!live.has(issue.id)}
                      fixing={open.has(issue.id)}
                      onFix={() => setOpen((prev) => new Map(prev).set(issue.id, issue))}
                    />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-dashed p-5 text-muted-foreground">
          <CircleCheck aria-hidden="true" className="size-5 text-up" />
          <p>Every check passed: next actions are set, nothing is overdue, and offers have their details.</p>
        </div>
      )}
    </section>
  );
}

function IssueRow({ issue, resolved, fixing, onFix }: { issue: AuditIssue; resolved: boolean; fixing: boolean; onFix: () => void }) {
  const ai = useAi();
  const [drafting, setDrafting] = useState(false);
  return (
    <li className="grid gap-2 rounded-lg border p-4" data-audit-rule={issue.rule}>
      <div className="flex flex-wrap items-center gap-2">
        <SeverityBadge severity={issue.severity} />
        <Link href={`/opportunity/?id=${issue.opportunityId}`} className="font-semibold underline-offset-2 hover:underline">
          {issue.title}
        </Link>
        {resolved ? (
          <Pill tone="win" icon={CircleCheck}>
            Resolved
          </Pill>
        ) : null}
      </div>
      <p>{issue.why}</p>
      {fixing && issue.fix.kind === "proposal" ? (
        <ApprovalCard heading="Suggested fix" ops={issue.fix.ops} />
      ) : !resolved ? (
        <div className="flex flex-wrap gap-2">
          {issue.fix.kind === "proposal" ? (
            <Button size="sm" variant="outline" onClick={onFix}>
              <Wrench aria-hidden="true" />
              {issue.fix.label}
              <span className="sr-only">: {issue.title}</span>
            </Button>
          ) : (
            <Button asChild size="sm" variant="outline">
              <Link href={issue.fix.href}>
                {issue.fix.label}
                <span className="sr-only">: {issue.title}</span>
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          )}
          {issue.draftable && ai.available && !drafting ? (
            <Button size="sm" variant="outline" onClick={() => setDrafting(true)}>
              <PenLine aria-hidden="true" />
              Draft Follow-Up
              <span className="sr-only">: {issue.title}</span>
            </Button>
          ) : null}
        </div>
      ) : null}
      {drafting ? <FollowUpDraft opportunityId={issue.opportunityId} /> : null}
      <WhyDisclosure evidence={issue.evidence} />
    </li>
  );
}

function FollowUpDraft({ opportunityId }: { opportunityId: string }) {
  const doc = useDoc();
  const ai = useAi();
  const { announce } = useC3();
  const [state, setState] = useState<{ kind: "loading" } | { kind: "ready"; text: string } | { kind: "error"; message: string }>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const opp = doc?.opportunities.find((o) => o.id === opportunityId);
    const t = ai.transport();
    if (!doc || !opp || !t) return;
    const controller = new AbortController();
    draftFollowUp({ doc, opp, now: new Date(), hideComp: doc.workspace.settings.hideComp, transport: t, signal: controller.signal })
      .then((d) => {
        ai.addLog({ kind: "draft", prompt: `Draft a follow-up for ${opp.company}`, tools: ["draft_message"], proposals: [] });
        setState({ kind: "ready", text: d.subject ? `Subject: ${d.subject}\n\n${d.body}` : d.body });
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        const e = toAiError(err);
        ai.addLog({ kind: "draft", prompt: `Draft a follow-up for ${opp.company}`, tools: [], proposals: [], error: e.message });
        setState({ kind: "error", message: e.message });
      });
    return () => controller.abort();
    // Draft once per attempt; the doc changing shouldn't redraft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt, opportunityId]);

  if (state.kind === "loading") return <p role="status" className="text-sm text-muted-foreground">Drafting a follow-up…</p>;
  if (state.kind === "error")
    return (
      <div className="grid gap-2">
        <p role="alert" className="text-sm font-medium text-destructive">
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
            <RefreshCw aria-hidden="true" />
            Try Again
          </Button>
        </div>
      </div>
    );
  return (
    <div className="grid gap-2">
      <label htmlFor={`draft-${opportunityId}`} className="font-medium">
        Follow-Up Draft
      </label>
      <TextArea id={`draft-${opportunityId}`} rows={7} value={state.text} onChange={(e) => setState({ kind: "ready", text: e.target.value })} aria-describedby={`draft-${opportunityId}-hint`} />
      <p id={`draft-${opportunityId}-hint`} className="text-sm text-muted-foreground">
        Edit it, then copy it into your email. C3 never sends anything.
      </p>
      <div>
        <Button
          size="sm"
          variant="outline"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(state.text);
              announce("Draft copied");
            } catch {
              announce("Couldn't copy. Select the text and copy it instead.");
            }
          }}
        >
          <ClipboardCopy aria-hidden="true" />
          Copy Draft
        </Button>
      </div>
    </div>
  );
}

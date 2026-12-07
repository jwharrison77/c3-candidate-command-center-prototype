"use client";

import { useState, type FormEvent } from "react";
import { CircleAlert, ClipboardCopy, RotateCcw, Save, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, TextArea } from "@/components/c3/field";
import { ApprovalCard } from "@/components/c3/ask/approval-card";
import { WhyDisclosure } from "@/components/c3/ask/ask-parts";
import { debriefInterview, type DebriefResult } from "@/lib/ai/assist";
import { toAiError } from "@/lib/ai/client";
import { useAi } from "@/lib/ai/context";
import { sensitiveError } from "@/lib/onboarding/sensitive";
import type { Interview } from "@/lib/schema";
import { useActions, useC3, useDoc } from "@/lib/store/context";

const RATING_LABELS = ["", "Poor", "Not great", "Okay", "Good", "Great"];

/** A saved debrief, read-only. */
export function DebriefSummary({ interview }: { interview: Interview }) {
  const d = interview.debrief;
  if (!d) return null;
  return (
    <div className="grid gap-1 rounded-lg bg-muted/50 p-3 text-sm">
      <p className="font-medium">Debrief{d.rating ? `: ${d.rating} of 5, ${RATING_LABELS[d.rating].toLowerCase()}` : ""}</p>
      {d.summary ? <p>{d.summary}</p> : null}
      {d.notes ? <p className="whitespace-pre-line text-muted-foreground">{d.notes}</p> : null}
      {d.followUps?.length ? (
        <ul className="list-disc pl-5">
          {d.followUps.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * Rough notes and a rating after an interview. Without a key, C3 saves them
 * as they are. With a key, the assistant summarizes them, drafts thank-you
 * notes to copy, and proposes the first follow-up as a next action.
 */
export function DebriefForm({ interview, onDone }: { interview: Interview; onDone: () => void }) {
  const doc = useDoc();
  const ai = useAi();
  const { guard } = useActions();
  const { announce } = useC3();
  const [notes, setNotes] = useState(interview.debrief?.notes ?? "");
  const [rating, setRating] = useState<number | undefined>(interview.debrief?.rating);
  const [error, setError] = useState<string>();
  const [state, setState] = useState<
    { kind: "idle" } | { kind: "loading" } | { kind: "done"; result: DebriefResult; logId: string } | { kind: "failed"; message: string }
  >({ kind: "idle" });
  const formId = `debrief-${interview.id}`;

  const check = () => {
    const sensitive = sensitiveError(notes);
    const problem = !notes.trim() ? "Add a few notes about how it went." : sensitive;
    setError(problem);
    return !problem;
  };

  // updateInterview returns nothing, so return true to tell a save from a failure (guard returns undefined on failure).
  const saveRaw = () =>
    guard(
      (r) => {
        r.updateInterview(interview.id, { debrief: { ...interview.debrief, notes: notes.trim(), rating, savedAt: new Date().toISOString() } });
        return true;
      },
      () => "Debrief saved",
    );

  const onSave = (e: FormEvent) => {
    e.preventDefault();
    if (!check()) return;
    if (saveRaw() !== undefined) onDone();
  };

  const summarize = async () => {
    if (!check() || !doc) return;
    const transport = ai.transport();
    if (!transport) return;
    if (saveRaw() === undefined) return;
    setState({ kind: "loading" });
    const opp = doc.opportunities.find((o) => o.id === interview.opportunityId);
    const prompt = `Debrief the ${opp?.company ?? ""} interview`.replace("  ", " ");
    try {
      const result = await debriefInterview({
        doc,
        interview,
        notes: notes.trim(),
        rating,
        now: new Date(),
        hideComp: doc.workspace.settings.hideComp,
        transport,
      });
      const logId = ai.addLog({
        kind: "debrief",
        prompt,
        tools: ["interview_debrief"],
        proposals: result.ops.length ? [{ summary: `Set next action: ${result.followUps[0].action}`, outcome: "shown" }] : [],
      });
      setState({ kind: "done", result, logId });
    } catch (err) {
      const message = toAiError(err).message;
      ai.addLog({ kind: "debrief", prompt, tools: [], proposals: [], error: message });
      setState({ kind: "failed", message });
    }
  };

  const copy = async (text: string, who: string) => {
    try {
      await navigator.clipboard.writeText(text);
      announce(`Copied the note for ${who}`);
    } catch {
      announce("Couldn't copy. Select the text and copy it instead.");
    }
  };

  return (
    <div className="grid gap-4 rounded-lg border p-4" data-debrief-form>
      <form id={formId} onSubmit={onSave} noValidate className="grid gap-4" aria-label="Interview debrief">
        <Field label="Your Notes" required error={error} hint="Rough is fine: what went well, what you'd answer differently, anything to follow up on.">
          {(p) => <TextArea {...p} autoFocus rows={5} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        <fieldset className="grid gap-2">
          <legend className="font-medium">How It Went (Optional)</legend>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <label
                key={n}
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 has-[:checked]:border-insight has-[:checked]:bg-insight/10"
              >
                <input type="radio" name={`${formId}-rating`} value={n} checked={rating === n} onChange={() => setRating(n)} className="size-4" />
                {n}
                <span className="text-sm text-muted-foreground">{RATING_LABELS[n]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant={ai.available ? "outline" : "default"}>
            <Save aria-hidden="true" />
            Save Debrief
          </Button>
          {ai.available ? (
            <Button type="button" onClick={() => void summarize()} disabled={state.kind === "loading"}>
              <Sparkles aria-hidden="true" />
              {state.kind === "loading" ? "Summarizing…" : "Save and Summarize"}
            </Button>
          ) : null}
          <Button type="button" variant="ghost" onClick={onDone}>
            Close
          </Button>
        </div>
        {!ai.available ? <p className="text-sm text-muted-foreground">Without an API key, C3 saves your notes and rating only.</p> : null}
      </form>

      <p role="status" className="text-sm text-muted-foreground">
        {state.kind === "loading" ? "Summarizing your notes…" : ""}
      </p>
      {state.kind === "failed" ? (
        <div className="grid gap-2" role="alert">
          <p className="flex items-start gap-2 font-medium text-destructive">
            <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {state.message} Your notes are saved.
          </p>
          <div>
            <Button size="sm" variant="outline" onClick={() => void summarize()}>
              <RotateCcw aria-hidden="true" />
              Try Again
            </Button>
          </div>
        </div>
      ) : null}

      {state.kind === "done" ? (
        <section aria-label="Debrief summary" className="grid gap-4" data-debrief-result>
          <div className="grid gap-2">
            <h4 className="font-semibold">Summary</h4>
            <p>{state.result.summary}</p>
          </div>
          {state.result.strongMoments.length ? (
            <div className="grid gap-1">
              <h4 className="font-semibold">Strong moments</h4>
              <ul className="list-disc pl-5">
                {state.result.strongMoments.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {state.result.gaps.length ? (
            <div className="grid gap-1">
              <h4 className="font-semibold">Gaps to address</h4>
              <ul className="list-disc pl-5">
                {state.result.gaps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {state.result.followUps.length ? (
            <div className="grid gap-1">
              <h4 className="font-semibold">Follow-ups</h4>
              <ul className="list-disc pl-5">
                {state.result.followUps.map((f) => (
                  <li key={f.action}>{f.action}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const r = state.result;
                guard(
                  (repo) =>
                    repo.updateInterview(interview.id, {
                      debrief: {
                        notes: notes.trim(),
                        rating,
                        summary: r.summary,
                        strongMoments: r.strongMoments,
                        gaps: r.gaps,
                        followUps: r.followUps.map((f) => f.action),
                        savedAt: new Date().toISOString(),
                      },
                    }),
                  () => "Summary saved to the debrief",
                );
              }}
            >
              <Save aria-hidden="true" />
              Save Summary to Debrief
            </Button>
          </div>
          {state.result.ops.length ? (
            <ApprovalCard heading="Set your next action" ops={state.result.ops} onOutcome={(o) => ai.setLogOutcome(state.logId, o)} />
          ) : null}
          {state.result.thankYouNotes.length ? (
            <div className="grid gap-3">
              <h4 className="font-semibold">Thank-you notes to copy</h4>
              <p className="text-sm text-muted-foreground">Edit them, then copy each into your email. C3 never sends anything.</p>
              {state.result.thankYouNotes.map((t) => (
                <ThankYouNote key={t.interviewer} interviewer={t.interviewer} initial={t.note} interviewId={interview.id} onCopy={copy} />
              ))}
            </div>
          ) : null}
          <WhyDisclosure tools={[{ name: "interview_debrief", detail: "your notes, rating, round and interviewer names", ok: true }]} />
        </section>
      ) : null}
    </div>
  );
}

function ThankYouNote({
  interviewer,
  initial,
  interviewId,
  onCopy,
}: {
  interviewer: string;
  initial: string;
  interviewId: string;
  onCopy: (text: string, who: string) => void;
}) {
  const [text, setText] = useState(initial);
  const id = `thanks-${interviewId}-${interviewer.replace(/\W+/g, "-")}`;
  return (
    <div className="grid gap-2" data-thank-you>
      <label htmlFor={id} className="font-medium">
        Note for {interviewer}
      </label>
      <TextArea id={id} rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      <div>
        <Button size="sm" variant="outline" onClick={() => onCopy(text, interviewer)}>
          <ClipboardCopy aria-hidden="true" />
          Copy Note<span className="sr-only"> for {interviewer}</span>
        </Button>
      </div>
    </div>
  );
}

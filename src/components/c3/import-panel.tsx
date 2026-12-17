"use client";

import { useId, useRef, useState } from "react";
import { FileSearch, Plus, Upload } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/c3/field";
import {
  isEmptyMerge,
  parseImportJson,
  type ImportInput,
  type MatchChoice,
  type MatchResolutions,
  type MergeSummary,
} from "@/lib/merge";
import type { C3Document } from "@/lib/schema";
import { useC3 } from "@/lib/store/context";

type Mode = "add" | "replace";
type Source = "file" | "paste";
type Pending =
  | { kind: "replace"; doc: C3Document; name: string }
  | { kind: "merge"; input: ImportInput; summary: MergeSummary; name: string; resolutions: MatchResolutions };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function mergeMessage(s: MergeSummary): string {
  const parts: string[] = [];
  if (s.newOpportunities.length) parts.push(`added ${plural(s.newOpportunities.length, "opportunity", "opportunities")}`);
  if (s.updatedOpportunities.length) parts.push(`updated ${s.updatedOpportunities.length}`);
  if (!parts.length && s.newContacts) parts.push(`added ${plural(s.newContacts, "contact", "contacts")}`);
  if (!parts.length && s.newResumes) parts.push(`added ${plural(s.newResumes, "resume version", "resume versions")}`);
  const text = parts.join(" and ");
  return text ? text[0].toUpperCase() + text.slice(1) : "Nothing new to add";
}

/**
 * Import JSON from a file or pasted text. "Add to My Data" merges an AI reply,
 * additions file or backup into the current data; "Replace All Data" restores
 * a backup. Both show what will happen and wait for confirmation.
 */
export function ImportPanel() {
  const { repo, announce, isDemo } = useC3();
  const baseId = useId();
  const fileId = `${baseId}-file`;
  const pasteId = `${baseId}-paste`;
  const pasteHintId = `${baseId}-paste-hint`;
  const errorId = `${baseId}-error`;
  const fileRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("add");
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState<{ text: string; source: Source } | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [lastSource, setLastSource] = useState<Source>("file");

  const clearFile = () => {
    if (fileRef.current) fileRef.current.value = "";
  };

  const fail = (text: string, source: Source) => {
    setError({ text: `${text} Your current data hasn't changed.`, source });
    announce("Import failed. Your current data hasn't changed.");
    if (source === "file") clearFile();
  };

  const review = (raw: string, name: string, source: Source) => {
    setError(null);
    setStatus(null);
    setLastSource(source);
    if (!repo) return;
    const parsed = parseImportJson(raw);
    if (!parsed.ok) return fail(parsed.error, source);
    const input: ImportInput = parsed.kind === "backup" ? { kind: "backup", doc: parsed.doc } : parsed;

    if (mode === "replace") {
      if (input.kind !== "backup") {
        return fail("This adds records rather than holding a full backup, so it can only be added. Choose Add to My Data and try again.", source);
      }
      setPending({ kind: "replace", doc: input.doc, name });
      return;
    }

    let plan;
    try {
      plan = repo.previewMerge(input);
    } catch (err) {
      return fail(err instanceof Error ? err.message : "This couldn't be read.", source);
    }
    if (!plan.ok) return fail(plan.error, source);
    if (isEmptyMerge(plan.summary)) {
      setStatus("Nothing new to add. Everything in this import is already in C3.");
      announce("Nothing new to add");
      if (source === "file") clearFile();
      return;
    }
    setPending({ kind: "merge", input, summary: plan.summary, name, resolutions: {} });
  };

  /** Re-plan with the person's choice for one possible duplicate, so the counts stay live. */
  const choose = (index: number, choice: MatchChoice) => {
    if (!pending || pending.kind !== "merge" || !repo) return;
    const resolutions = { ...pending.resolutions, [index]: choice };
    const plan = repo.previewMerge(pending.input, resolutions);
    if (!plan.ok) return setError({ text: `${plan.error} Your current data hasn't changed.`, source: lastSource });
    setPending({ ...pending, summary: plan.summary, resolutions });
    const s = plan.summary;
    announce(`${s.newOpportunities.length} new, ${s.updatedOpportunities.length} updated`);
  };

  const close = () => {
    setPending(null);
    clearFile();
  };

  const restoreFocus = () => (lastSource === "paste" ? document.getElementById(pasteId) : fileRef.current)?.focus();

  const confirm = () => {
    if (!pending || !repo) return;
    try {
      if (pending.kind === "replace") {
        repo.replaceDocument(pending.doc);
        announce(`Imported ${pending.doc.opportunities.length} opportunities.`);
      } else {
        const summary = repo.mergeImport(pending.input, pending.resolutions);
        announce(mergeMessage(summary));
        if (lastSource === "paste") setPasted("");
      }
    } catch (err) {
      setError({ text: err instanceof Error ? err.message : "Import failed. Your current data hasn't changed.", source: lastSource });
    }
    close();
  };

  const where = isDemo ? "for this demo session" : "in this browser";

  return (
    <div className="grid min-w-0 gap-4">
      <fieldset className="grid min-w-0 gap-2">
        <legend className="mb-1 text-sm font-medium">Import Mode</legend>
        {(
          [
            ["add", "Add to My Data", "Keeps everything you have and adds what's new. Use this for an AI reply or records from another browser."],
            ["replace", "Replace All Data", `Restores a full backup. Everything currently in C3 ${where} is replaced.`],
          ] as const
        ).map(([value, label, hint]) => (
          <label key={value} className="flex min-h-11 items-start gap-3">
            <input
              type="radio"
              name={`${baseId}-mode`}
              value={value}
              checked={mode === value}
              onChange={() => setMode(value)}
              aria-describedby={`${baseId}-${value}-hint`}
              className="mt-1 size-4 shrink-0 accent-current"
            />
            <span className="grid gap-0.5">
              <span>{label}</span>
              <span id={`${baseId}-${value}-hint`} className="text-sm text-muted-foreground">
                {hint}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="grid min-w-0 gap-2">
        <label htmlFor={fileId} className="text-sm font-medium">
          JSON File (.json)
        </label>
        <input
          ref={fileRef}
          id={fileId}
          type="file"
          accept="application/json,.json"
          aria-describedby={error?.source === "file" ? errorId : undefined}
          aria-invalid={error?.source === "file" ? true : undefined}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (file) review(await file.text(), file.name, "file");
          }}
          className="w-full min-w-0 max-w-full text-sm file:mr-3 file:min-h-11 file:rounded-md file:border file:border-input file:bg-background file:px-3 file:text-sm file:font-medium file:text-foreground"
        />
      </div>

      <form
        className="grid min-w-0 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (pasted.trim()) review(pasted, "The pasted JSON", "paste");
        }}
      >
        <label htmlFor={pasteId} className="text-sm font-medium">
          Or Paste JSON
        </label>
        <TextArea
          id={pasteId}
          rows={6}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          spellCheck={false}
          aria-describedby={[pasteHintId, error?.source === "paste" ? errorId : null].filter(Boolean).join(" ")}
          aria-invalid={error?.source === "paste" ? true : undefined}
          className="font-mono"
        />
        <p id={pasteHintId} className="text-sm text-muted-foreground">
          Paste the reply from your AI assistant. A Markdown code block around the JSON is fine.
        </p>
        <div>
          <Button type="submit" variant="outline" size="lg" disabled={!pasted.trim()}>
            <FileSearch aria-hidden="true" />
            Review Import
          </Button>
        </div>
      </form>

      {error ? (
        <p id={errorId} role="alert" className="text-sm font-medium text-destructive">
          {error.text}
        </p>
      ) : null}
      {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}

      <AlertDialog open={!!pending} onOpenChange={(open) => (open ? undefined : close())}>
        <AlertDialogContent
          className="max-h-[90dvh] overflow-y-auto"
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            restoreFocus();
          }}
        >
          {pending?.kind === "replace" ? (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>Replace your data with this backup?</AlertDialogTitle>
                <AlertDialogDescription>
                  {pending.name} contains the items below. Importing replaces everything currently in C3 {where}. Export first if you want to keep a copy.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <Counts
                rows={[
                  ["Opportunities", pending.doc.opportunities.length],
                  ["Events", pending.doc.events.length],
                  ["Interviews", pending.doc.interviews.length],
                  ["Contacts", pending.doc.contacts.length],
                  ["Resume versions", pending.doc.resumeVersions.length],
                  ["Onboarding tasks", pending.doc.onboardingTasks.length],
                ]}
              />
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={confirm}>
                  <Upload aria-hidden="true" />
                  Replace Data
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          ) : pending?.kind === "merge" ? (
            <MergeReview summary={pending.summary} name={pending.name} onChoose={choose} onConfirm={confirm} />
          ) : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Counts({ rows }: { rows: [string, number][] }) {
  return (
    <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 text-sm">
      {rows.map(([label, n]) => (
        <div key={label} className="contents">
          <dt>{label}</dt>
          <dd className="text-right font-medium tabular-nums">{n}</dd>
        </div>
      ))}
    </dl>
  );
}

function MergeReview({
  summary: s,
  name,
  onChoose,
  onConfirm,
}: {
  summary: MergeSummary;
  name: string;
  onChoose: (index: number, choice: MatchChoice) => void;
  onConfirm: () => void;
}) {
  const baseId = useId();
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Add these records to your data?</AlertDialogTitle>
        <AlertDialogDescription>
          {name} adds the items below. Nothing in C3 is removed or overwritten. Matching opportunities only gain new activity and fill in blank details.
        </AlertDialogDescription>
      </AlertDialogHeader>
      <Counts
        rows={[
          ["New opportunities", s.newOpportunities.length],
          ["Updated opportunities", s.updatedOpportunities.length],
          ["New events", s.newEvents],
          ["New interviews", s.newInterviews],
          ["New contacts", s.newContacts],
          ["New resume versions", s.newResumes],
        ]}
      />
      {s.possibleMatches.length ? (
        <section aria-labelledby={`${baseId}-dupes`} className="grid min-w-0 gap-3 rounded-lg border p-4">
          <h3 id={`${baseId}-dupes`} className="font-semibold">
            Possible Duplicates
          </h3>
          <p className="text-sm text-muted-foreground">
            {s.possibleMatches.length === 1 ? "This looks like a card" : "These look like cards"} you already track: same company, and one role title contains the other. Choose
            whether to add the new activity to the existing card or create a separate one.
          </p>
          {s.possibleMatches.map((m) => (
            <fieldset key={m.index} className="grid min-w-0 gap-1">
              <legend className="mb-1 font-medium break-words">{m.incoming}</legend>
              {(
                [
                  ["existing", `Add to Existing: ${m.existingLabel}`],
                  ["new", "Create New Card"],
                ] as const
              ).map(([value, text]) => (
                <label key={value} className="flex min-h-11 min-w-0 cursor-pointer items-center gap-3 rounded-md px-1">
                  <input
                    type="radio"
                    name={`${baseId}-match-${m.index}`}
                    value={value}
                    checked={m.choice === value}
                    onChange={() => onChoose(m.index, value)}
                    className="size-4 shrink-0 accent-current"
                  />
                  <span className="min-w-0 break-words">{text}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </section>
      ) : null}
      {s.newOpportunities.length ? (
        <div className="grid gap-1 text-sm">
          <h3 className="font-semibold">New</h3>
          <ul className="list-disc pl-5">
            {s.newOpportunities.map((l, i) => (
              <li key={`${l}-${i}`}>{l}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {s.updatedOpportunities.length ? (
        <div className="grid gap-1 text-sm">
          <h3 className="font-semibold">Updated</h3>
          <ul className="list-disc pl-5">
            {s.updatedOpportunities.map((u, i) => (
              <li key={`${u.label}-${i}`}>
                {u.label}
                {u.events || u.interviews
                  ? ` (${[u.events ? plural(u.events, "event", "events") : "", u.interviews ? plural(u.interviews, "interview", "interviews") : ""].filter(Boolean).join(", ")})`
                  : " (details filled in)"}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {s.unchangedOpportunities || s.reusedContacts || s.reusedResumes ? (
        <p className="text-sm text-muted-foreground">
          Already in C3, so reused instead of duplicated:{" "}
          {[
            s.unchangedOpportunities ? plural(s.unchangedOpportunities, "opportunity", "opportunities") : "",
            s.reusedContacts ? plural(s.reusedContacts, "contact", "contacts") : "",
            s.reusedResumes ? plural(s.reusedResumes, "resume version", "resume versions") : "",
          ]
            .filter(Boolean)
            .join(", ")}
          .
        </p>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction onClick={onConfirm}>
          <Plus aria-hidden="true" />
          Add to My Data
        </AlertDialogAction>
      </AlertDialogFooter>
    </>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { ExternalLink, FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, TextInput } from "@/components/c3/field";
import { formatDate, parseDue, resumeStats, toDateInputValue } from "@/lib/derive";
import type { ResumeVersion } from "@/lib/schema";
import { useActions, useDoc } from "@/lib/store/context";

function ResumeForm({ resume, onDone }: { resume?: ResumeVersion; onDone: () => void }) {
  const { guard } = useActions();
  const [name, setName] = useState(resume?.name ?? "");
  const [focus, setFocus] = useState(resume?.focus ?? "");
  const [fileUrl, setFileUrl] = useState(resume?.fileUrl ?? "");
  const [createdDate, setCreatedDate] = useState(resume?.createdDate.slice(0, 10) ?? toDateInputValue(new Date()));
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Give this version a name, like \"PM: Platform\".";
    if (!createdDate) next.createdDate = "Enter the date you made this version.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const fields = { name: name.trim(), focus: focus.trim(), fileUrl: fileUrl.trim() || undefined, createdDate };
    const ok = guard(
      (r) => {
        if (resume) r.updateResume(resume.id, fields);
        else r.createResume(fields);
        return true;
      },
      () => (resume ? `Saved ${fields.name}` : `Added ${fields.name}`),
    );
    if (ok) onDone();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-3">
      <Field label="Name" required error={errors.name}>
        {(p) => <TextInput {...p} autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
      </Field>
      <Field label="Focus" hint="What this version emphasizes.">
        {(p) => <TextInput {...p} value={focus} onChange={(e) => setFocus(e.target.value)} />}
      </Field>
      <Field label="File link" hint="Optional link to the file, for example in your cloud drive.">
        {(p) => <TextInput {...p} type="url" value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} />}
      </Field>
      <Field label="Created" required error={errors.createdDate}>
        {(p) => <TextInput {...p} type="date" value={createdDate} onChange={(e) => setCreatedDate(e.target.value)} />}
      </Field>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg">
          {resume ? "Save resume" : "Add resume"}
        </Button>
      </div>
    </form>
  );
}

function ResumeDialog({ resume }: { resume?: ResumeVersion }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {resume ? (
          <Button variant="outline" size="sm">
            <Pencil aria-hidden="true" />
            Edit<span className="sr-only"> {resume.name}</span>
          </Button>
        ) : (
          <Button size="lg">
            <Plus aria-hidden="true" />
            Add resume version
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{resume ? `Edit ${resume.name}` : "Add resume version"}</DialogTitle>
        </DialogHeader>
        <ResumeForm resume={resume} onDone={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}

export function ResumesView() {
  const doc = useDoc();
  const { guard } = useActions();
  if (!doc) return null;

  return (
    <div className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Resumes</h1>
          <p className="text-sm text-muted-foreground">
            Response rate counts opportunities that reached Recruiter Screening or later.
          </p>
        </div>
        <ResumeDialog />
      </div>

      {doc.resumeVersions.length ? (
        <ul className="grid gap-3 md:grid-cols-2">
          {doc.resumeVersions.map((r) => {
            const s = resumeStats(doc, r.id);
            return (
              <li key={r.id} className="grid content-start gap-3 rounded-xl border bg-card p-4">
                <div className="flex items-start gap-2">
                  <FileText aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
                  <div className="min-w-0">
                    <h2 className="font-semibold">{r.name}</h2>
                    {r.focus ? <p className="text-sm text-muted-foreground">{r.focus}</p> : null}
                    <p className="text-xs text-muted-foreground">Created {formatDate(parseDue(r.createdDate.slice(0, 10)))}</p>
                  </div>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-surface p-2">
                    <dt className="text-xs text-muted-foreground">Used</dt>
                    <dd className="text-lg font-semibold tabular-nums">{s.used}</dd>
                  </div>
                  <div className="rounded-lg bg-surface p-2">
                    <dt className="text-xs text-muted-foreground">Reached screening</dt>
                    <dd className="text-lg font-semibold tabular-nums">{s.reached}</dd>
                  </div>
                  <div className="rounded-lg bg-surface p-2">
                    <dt className="text-xs text-muted-foreground">Response rate</dt>
                    <dd className="text-lg font-semibold tabular-nums">{s.rate === null ? "n/a" : `${s.rate}%`}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap gap-2">
                  {r.fileUrl ? (
                    <Button asChild variant="ghost" size="sm">
                      <a href={r.fileUrl} target="_blank" rel="noreferrer noopener">
                        <ExternalLink aria-hidden="true" />
                        Open file<span className="sr-only"> for {r.name} (opens in a new tab)</span>
                      </a>
                    </Button>
                  ) : null}
                  <ResumeDialog resume={r} />
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm">
                        <Trash2 aria-hidden="true" />
                        Delete<span className="sr-only"> {r.name}</span>
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete {r.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          {s.used
                            ? `${s.used} ${s.used === 1 ? "opportunity uses" : "opportunities use"} this version. They'll be left without a resume version.`
                            : "No opportunities use this version."}
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Keep it</AlertDialogCancel>
                        <AlertDialogAction onClick={() => guard((x) => x.deleteResume(r.id), () => `Deleted ${r.name}`)}>
                          Delete
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          <p>No resume versions yet.</p>
          <p>Add each version you send out, then pick it on an opportunity to see which one gets responses.</p>
        </div>
      )}
    </div>
  );
}

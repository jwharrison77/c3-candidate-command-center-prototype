"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AtSign, MessageSquare, Share2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, NativeSelect, TextArea } from "@/components/c3/field";
import { SectionCard } from "@/components/team/parts";
import { useC3 } from "@/lib/store/context";
import { cantSee, mentionsOf, noteParts, notesFor, parseMentions, subjectInfo } from "@/lib/team/notes";
import { actorName, DEPARTMENT_LABELS, staff, staffLabel } from "@/lib/team/people";
import type { Note, NoteSubject, TeamDoc } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";

const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${dateFmt.format(d)} at ${timeFmt.format(d)}`;
};

const KIND_WORD: Record<NoteSubject["kind"], string> = { candidate: "candidate", hire: "new hire" };

/** A note's text with each mention picked out. */
export function NoteBody({ note }: { note: Note }) {
  return (
    <p className="break-words whitespace-pre-wrap">
      {noteParts(note).map((p, i) =>
        p.mention ? (
          <strong key={i} className="font-semibold text-insight">
            {p.text}
          </strong>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </p>
  );
}

export function NoteMeta({ doc, note }: { doc: TeamDoc; note: Note }) {
  return (
    <p className="text-sm text-muted-foreground">
      <span className="font-medium text-foreground">{staffLabel(doc, note.author)}</span>
      {note.share ? " shared this" : ""} · {when(note.createdAt)}
    </p>
  );
}

/** Warns before posting when someone mentioned couldn't open the record in their role. */
function AccessWarning({ doc, names, subject }: { doc: TeamDoc; names: string[]; subject: NoteSubject }) {
  const blocked = cantSee(doc, names, subject);
  return (
    <div aria-live="polite">
      {blocked.length ? (
        <p className="flex items-start gap-2 rounded-lg border bg-notice-bg px-4 py-3 text-sm text-notice-fg">
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <span>
            {blocked.map((n) => staffLabel(doc, n)).join(", ")} can&apos;t open this {KIND_WORD[subject.kind]} in their role, so they won&apos;t be able to
            read the note. You can still post it.
          </span>
        </p>
      ) : null}
    </div>
  );
}

/** Choose someone on staff, labelled with their department. */
function StaffSelect({ doc, id, value, onChange, placeholder, ...rest }: { doc: TeamDoc; id: string; value: string; onChange: (v: string) => void; placeholder: string } & Record<string, unknown>) {
  const people = staff(doc);
  const groups = [...new Set(people.map((p) => p.department))];
  return (
    <NativeSelect id={id} value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      <option value="">{placeholder}</option>
      {groups.map((d) => (
        <optgroup key={d} label={DEPARTMENT_LABELS[d]}>
          {people
            .filter((p) => p.department === d)
            .map((p) => (
              <option key={p.name} value={p.name}>
                {p.name} ({DEPARTMENT_LABELS[p.department]})
              </option>
            ))}
        </optgroup>
      ))}
    </NativeSelect>
  );
}

function ShareForm({ subject, name }: { subject: NoteSubject; name: string }) {
  const { fullDoc, addNote } = useTeam();
  const { announce } = useC3();
  const [person, setPerson] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string>();
  if (!fullDoc) return null;

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!person) {
      setError("Choose who to share with.");
      (e.currentTarget.elements.namedItem("share-with") as HTMLElement | null)?.focus();
      return;
    }
    addNote(subject, `Shared ${name} with @${person}${message.trim() ? `: ${message.trim()}` : ""}`, true);
    announce(`Shared ${name} with ${person}`);
    setPerson("");
    setMessage("");
    setError(undefined);
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 rounded-lg border p-4" aria-label={`Share ${name}`}>
      <h3 className="font-semibold">Share with a colleague</h3>
      <Field label="Share With" error={error}>
        {(p) => <StaffSelect {...p} doc={fullDoc} name="share-with" value={person} onChange={setPerson} placeholder="Choose a person" />}
      </Field>
      <Field label="Message" hint="Optional. Say why you're sharing.">
        {(p) => <TextArea {...p} rows={2} value={message} onChange={(e) => setMessage(e.target.value)} />}
      </Field>
      {person ? <AccessWarning doc={fullDoc} names={[person]} subject={subject} /> : null}
      <div>
        <Button type="submit" size="lg">
          <Share2 aria-hidden="true" />
          Share Candidate
        </Button>
      </div>
    </form>
  );
}

function NoteForm({ subject }: { subject: NoteSubject }) {
  const { fullDoc, addNote } = useTeam();
  const { announce } = useC3();
  const [body, setBody] = useState("");
  const [mention, setMention] = useState("");
  const [error, setError] = useState<string>();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  if (!fullDoc) return null;
  const mentioned = parseMentions(body, staff(fullDoc));

  const insertMention = () => {
    if (!mention) return;
    const el = bodyRef.current;
    const at = el?.selectionStart ?? body.length;
    const before = body.slice(0, at);
    const token = `${before && !/\s$/.test(before) ? " " : ""}@${mention} `;
    const next = before + token + body.slice(at);
    setBody(next);
    setMention("");
    announce(`Mentioned ${mention}`);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!body.trim()) {
      setError("Write a note first.");
      bodyRef.current?.focus();
      return;
    }
    const note = addNote(subject, body);
    if (!note) return;
    announce(note.mentions.length ? `Note posted. Mentioned ${note.mentions.join(", ")}` : "Note posted");
    setBody("");
    setError(undefined);
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <Field label="Add a Note" hint="Type @ and a name, or pick someone below, to mention them." error={error}>
        {(p) => <TextArea {...p} ref={bodyRef} rows={3} value={body} onChange={(e) => setBody(e.target.value)} />}
      </Field>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Mention Someone" className="min-w-0 flex-1 sm:min-w-56">
          {(p) => <StaffSelect {...p} doc={fullDoc} value={mention} onChange={setMention} placeholder="Choose a person" />}
        </Field>
        <Button type="button" variant="outline" size="lg" onClick={insertMention} disabled={!mention}>
          <AtSign aria-hidden="true" />
          Add Mention
        </Button>
      </div>
      <AccessWarning doc={fullDoc} names={mentioned} subject={subject} />
      <div>
        <Button type="submit" size="lg">
          Post Note
        </Button>
      </div>
    </form>
  );
}

/**
 * Notes on a candidate or new hire, newest first, with a way to add one and,
 * for candidates, to share them with a colleague.
 */
export function NotesButton({ subject, name, className }: { subject: NoteSubject; name: string; className?: string }) {
  const { doc, fullDoc } = useTeam();
  const [open, setOpen] = useState(false);
  if (!doc || !fullDoc) return null;
  const notes = notesFor(doc, subject);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className={className}>
          <MessageSquare aria-hidden="true" />
          Notes
          {notes.length ? <span className="tabular"> ({notes.length})</span> : null}
          <span className="sr-only"> for {name}</span>
        </Button>
      </DialogTrigger>
      {open ? (
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="pr-8">Notes on {name}</DialogTitle>
            <DialogDescription>
              Notes are visible to everyone who can open this {KIND_WORD[subject.kind]} in their role. Don&apos;t add sensitive details like Social Security
              numbers, pay or health information.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-5">
            {notes.length ? (
              <ol className="grid gap-3" aria-label={`Notes on ${name}`}>
                {[...notes].reverse().map((n) => (
                  <li key={n.id} className="grid gap-1 rounded-lg border bg-surface p-3">
                    <NoteMeta doc={fullDoc} note={n} />
                    <NoteBody note={n} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-muted-foreground">No notes yet. Add context for the team, and mention someone to bring them in.</p>
            )}
            <NoteForm subject={subject} />
            {subject.kind === "candidate" ? <ShareForm subject={subject} name={name} /> : null}
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

/** Notes that mention the person you're viewing as, newest first. */
export function MentionsForYou() {
  const { doc, fullDoc, viewer } = useTeam();
  if (!doc || !fullDoc) return null;
  const me = actorName(fullDoc, viewer);
  const notes = mentionsOf(doc, me).slice(0, 6);
  const standIn = viewer.role === "hr-admin" || viewer.role === "it";
  return (
    <SectionCard
      id="mentions"
      title="Mentions for you"
      description={`Notes that mention ${staffLabel(fullDoc, me)}, newest first.${standIn ? ` In this demo, you're viewing as ${me}.` : ""}`}
    >
      {notes.length ? (
        <ul className="grid gap-3">
          {notes.map((n) => {
            const s = subjectInfo(fullDoc, n.subject);
            return (
              <li key={n.id} className="grid gap-1 rounded-lg border p-3">
                <NoteMeta doc={fullDoc} note={n} />
                <NoteBody note={n} />
                {s ? (
                  <Link href={s.href} className="inline-flex min-h-11 w-fit items-center text-sm font-medium underline underline-offset-4">
                    {s.name}: {s.context}
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">
          No one has mentioned you yet. When someone writes @{me} in a note on a candidate or new hire, it shows here.
        </p>
      )}
    </SectionCard>
  );
}

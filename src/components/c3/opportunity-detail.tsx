"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  CalendarPlus,
  ExternalLink,
  MessageSquarePlus,
  Pause,
  Play,
  Plus,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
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
import {
  BallBadge,
  CelebrationBadge,
  FormatChip,
  FreshnessBadge,
  HoldBadge,
  StageBadge,
} from "@/components/c3/badges";
import { CompHidden, useHideComp } from "@/components/c3/comp";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/c3/field";
import { EventForm, InterviewForm, StageOptions } from "@/components/c3/forms";
import { MoveToMenu, useStageMover } from "@/components/c3/move";
import {
  CONTACT_TYPE_LABELS,
  EVENT_TYPE_LABELS,
  compSummary,
  daysQuiet,
  eventsFor,
  findStage,
  formatDate,
  formatDateTimeWithZone,
  formatMoney,
  interviewsFor,
  isStale,
  parseDue,
  relativeTime,
  roundProgress,
} from "@/lib/derive";
import {
  CLOSED_REASONS,
  CONTACT_TYPES,
  RATE_TYPES,
  ROUND_STATUSES,
  SOURCES,
  STAGE_IDS,
  WORK_MODES,
  type ClosedReason,
  type CompPackage,
  type ContactType,
  type InterviewRound,
  type Opportunity,
  type RateType,
  type RoundStatus,
} from "@/lib/schema";
import { newId } from "@/lib/store/repository";
import { useActions, useC3, useDoc, useNow } from "@/lib/store/context";

function Section({ title, id, children, action }: { title: string; id: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-3 border-t pt-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-base font-semibold">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  );
}

export function OpportunityDetail({
  opportunity: opp,
  headingLevel = 1,
  showFullPageLink,
  TitleSlot,
  onDeleted,
}: {
  opportunity: Opportunity;
  headingLevel?: 1 | 2;
  showFullPageLink?: boolean;
  onDeleted?: () => void;
  /** Lets the sheet supply its accessible title element. */
  TitleSlot?: (props: { children: ReactNode; className?: string }) => ReactNode;
}) {
  const doc = useDoc();
  const now = useNow();
  const { celebrating } = useC3();
  const { toggleHold } = useActions();
  const { requestMove, dialog } = useStageMover();
  const [eventOpen, setEventOpen] = useState(false);
  const [interviewOpen, setInterviewOpen] = useState(false);
  if (!doc) return null;

  const stage = findStage(doc, opp.stageId);
  const stale = isStale(doc, opp, now);
  const progress = roundProgress(opp);
  const H = headingLevel === 1 ? "h1" : "h2";
  const title = (
    <>
      <span className="block">{opp.company}</span>
      <span className="block text-base font-normal text-muted-foreground">{opp.roleTitle}</span>
    </>
  );

  return (
    <div className="grid min-w-0 gap-5">
      <header className="grid gap-3">
        {TitleSlot ? (
          <TitleSlot className="text-xl font-semibold leading-tight">{title}</TitleSlot>
        ) : (
          <H className="text-3xl font-semibold leading-tight tracking-tight">{title}</H>
        )}
        <div className="flex flex-wrap gap-1.5">
          {stage ? <StageBadge name={stage.name} group={stage.group} /> : null}
          <BallBadge ball={opp.ballInCourt} />
          {stale ? <FreshnessBadge days={daysQuiet(doc, opp, now)} /> : null}
          {opp.onHold ? <HoldBadge /> : null}
          {celebrating.has(opp.id) && stage ? <CelebrationBadge stageName={stage.name} /> : null}
        </div>
        {opp.onHold && opp.onHoldResumeDate ? (
          <p className="text-sm text-muted-foreground">On hold until {formatDate(parseDue(opp.onHoldResumeDate))}.</p>
        ) : null}
        {stage?.id === STAGE_IDS.closed && opp.closedReason ? (
          <p className="text-sm text-muted-foreground">Closed reason: {opp.closedReason}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Dialog open={eventOpen} onOpenChange={setEventOpen}>
            <DialogTrigger asChild>
              <Button size="lg">
                <MessageSquarePlus aria-hidden="true" />
                Add event
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Log event: {opp.company}</DialogTitle>
              </DialogHeader>
              <EventForm opportunity={opp} onDone={() => setEventOpen(false)} onCancel={() => setEventOpen(false)} />
            </DialogContent>
          </Dialog>
          <Dialog open={interviewOpen} onOpenChange={setInterviewOpen}>
            <DialogTrigger asChild>
              <Button size="lg" variant="outline">
                <CalendarPlus aria-hidden="true" />
                Schedule interview
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>Schedule interview: {opp.company}</DialogTitle>
              </DialogHeader>
              <InterviewForm
                opportunity={opp}
                onDone={() => setInterviewOpen(false)}
                onCancel={() => setInterviewOpen(false)}
              />
            </DialogContent>
          </Dialog>
          <Button size="lg" variant="outline" aria-pressed={opp.onHold} onClick={() => toggleHold(opp.id, !opp.onHold)}>
            {opp.onHold ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            {opp.onHold ? "Resume (on hold)" : "Put on hold"}
          </Button>
          <MoveToMenu opportunity={opp} onMove={requestMove} size="lg" />
          {showFullPageLink ? (
            <Button asChild size="lg" variant="ghost">
              <Link href={`/opportunity/?id=${opp.id}`}>
                <ExternalLink aria-hidden="true" />
                Open full page
              </Link>
            </Button>
          ) : null}
        </div>
        {dialog}
      </header>

      <DetailsForm key={opp.id} opp={opp} />
      <RoundsEditor key={`rounds-${opp.id}`} opp={opp} progressLabel={progress ? `Round ${progress.current} of ${progress.total}` : null} />
      <InterviewsList opp={opp} now={now} />
      <ContactsSection opp={opp} />
      <CompSection key={`comp-${opp.id}-${opp.comp ? "y" : "n"}`} opp={opp} />
      <Timeline opp={opp} />
      <DangerZone opp={opp} onDeleted={onDeleted} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editable fields
// ---------------------------------------------------------------------------

type Editable = Pick<
  Opportunity,
  | "company"
  | "roleTitle"
  | "stageId"
  | "source"
  | "atsName"
  | "jobUrl"
  | "location"
  | "workMode"
  | "ballInCourt"
  | "nextAction"
  | "nextActionDue"
  | "onHoldResumeDate"
  | "closedReason"
  | "resumeVersionId"
  | "notes"
>;

function DetailsForm({ opp }: { opp: Opportunity }) {
  const doc = useDoc();
  const { guard, move } = useActions();
  // Only edited fields live here, so outside changes (events, moves) never get overwritten.
  const [changes, setChanges] = useState<Partial<Record<keyof Editable, string>>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  if (!doc) return null;

  const val = (k: keyof Editable): string => changes[k] ?? ((opp[k] as string | undefined) ?? "");
  const set = (k: keyof Editable) => (e: { target: { value: string } }) =>
    setChanges((c) => ({ ...c, [k]: e.target.value }));
  const dirty = Object.keys(changes).length > 0;
  const stageId = val("stageId");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!val("company").trim()) next.company = "Enter the company name.";
    if (!val("roleTitle").trim()) next.roleTitle = "Enter the role title.";
    if (stageId === STAGE_IDS.closed && !val("closedReason")) next.closedReason = "Choose why it's closed.";
    setErrors(next);
    if (Object.keys(next).length) {
      document.querySelector<HTMLElement>(`[data-detail-field="${Object.keys(next)[0]}"]`)?.focus();
      return;
    }
    const { stageId: newStage, closedReason, ...rest } = changes;
    const patch: Record<string, string | undefined> = {};
    for (const [k, v] of Object.entries(rest)) patch[k] = v?.trim() ? v.trim() : undefined;
    if (closedReason !== undefined && stageId === STAGE_IDS.closed) patch.closedReason = closedReason;
    const stageChanged = !!newStage && newStage !== opp.stageId;
    if (Object.keys(patch).length) {
      const saved = guard(
        (r) => r.updateOpportunity(opp.id, patch as Partial<Opportunity>),
        // A stage change announces the move instead.
        stageChanged ? undefined : (o) => `Saved changes to ${o.company}`,
      );
      if (!saved) return;
    }
    if (stageChanged) move(opp.id, newStage, (closedReason || opp.closedReason) as ClosedReason | undefined);
    setChanges({});
  };

  return (
    <Section title="Details" id={`details-${opp.id}`}>
      <form onSubmit={submit} noValidate className="grid gap-3" aria-labelledby={`details-${opp.id}`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Company" required error={errors.company}>
            {(p) => <TextInput {...p} data-detail-field="company" value={val("company")} onChange={set("company")} />}
          </Field>
          <Field label="Role title" required error={errors.roleTitle}>
            {(p) => <TextInput {...p} data-detail-field="roleTitle" value={val("roleTitle")} onChange={set("roleTitle")} />}
          </Field>
          <Field label="Stage">
            {(p) => (
              <NativeSelect {...p} value={stageId} onChange={set("stageId")}>
                <StageOptions />
              </NativeSelect>
            )}
          </Field>
          {stageId === STAGE_IDS.closed ? (
            <Field label="Closed reason" required error={errors.closedReason}>
              {(p) => (
                <NativeSelect {...p} data-detail-field="closedReason" value={val("closedReason")} onChange={set("closedReason")}>
                  <option value="">Choose a reason</option>
                  {CLOSED_REASONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          ) : null}
          <Field label="Ball in court">
            {(p) => (
              <NativeSelect {...p} value={val("ballInCourt")} onChange={set("ballInCourt")}>
                <option value="me">Your move</option>
                <option value="them">Waiting on them</option>
              </NativeSelect>
            )}
          </Field>
          <Field label="Source">
            {(p) => (
              <NativeSelect {...p} value={val("source")} onChange={set("source")}>
                {SOURCES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          {val("source") === "ATS" ? (
            <Field label="ATS name" hint="For example Greenhouse, Lever or Workday.">
              {(p) => <TextInput {...p} value={val("atsName")} onChange={set("atsName")} />}
            </Field>
          ) : null}
          <Field label="Next action">
            {(p) => <TextInput {...p} value={val("nextAction")} onChange={set("nextAction")} />}
          </Field>
          <Field label="Next action due">
            {(p) => <TextInput {...p} type="date" value={val("nextActionDue").slice(0, 10)} onChange={set("nextActionDue")} />}
          </Field>
          <Field label="Location">
            {(p) => <TextInput {...p} value={val("location")} onChange={set("location")} />}
          </Field>
          <Field label="Work mode">
            {(p) => (
              <NativeSelect {...p} value={val("workMode")} onChange={set("workMode")}>
                <option value="">Not set</option>
                {WORK_MODES.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Job URL">
            {(p) => <TextInput {...p} type="url" value={val("jobUrl")} onChange={set("jobUrl")} />}
          </Field>
          <Field label="Resume version">
            {(p) => (
              <NativeSelect {...p} value={val("resumeVersionId")} onChange={set("resumeVersionId")}>
                <option value="">None</option>
                {doc.resumeVersions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          {opp.onHold ? (
            <Field label="Resume on hold on">
              {(p) => (
                <TextInput {...p} type="date" value={val("onHoldResumeDate").slice(0, 10)} onChange={set("onHoldResumeDate")} />
              )}
            </Field>
          ) : null}
          <Field label="Notes" className="sm:col-span-2">
            {(p) => <TextArea {...p} value={val("notes")} onChange={set("notes")} />}
          </Field>
        </div>
        {opp.jobUrl ? (
          <p className="text-sm">
            <a href={opp.jobUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 underline underline-offset-2">
              View job posting
              <ExternalLink aria-hidden="true" className="size-3.5" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          {dirty ? <p className="mr-auto text-sm text-muted-foreground">You have unsaved changes.</p> : null}
          {dirty ? (
            <Button type="button" variant="outline" size="lg" onClick={() => setChanges({})}>
              Discard
            </Button>
          ) : null}
          <Button type="submit" size="lg" disabled={!dirty}>
            Save changes
          </Button>
        </div>
      </form>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Interview rounds
// ---------------------------------------------------------------------------

function RoundsEditor({ opp, progressLabel }: { opp: Opportunity; progressLabel: string | null }) {
  const { guard } = useActions();
  const [newName, setNewName] = useState("");
  const rounds = opp.interviewRounds;
  const save = (next: InterviewRound[], message?: string) =>
    guard((r) => r.setRounds(opp.id, next), message ? () => message : undefined);

  const moveRound = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= rounds.length) return;
    const next = [...rounds];
    [next[i], next[j]] = [next[j], next[i]];
    save(next, `Moved ${rounds[i].name} to position ${j + 1}`);
  };

  return (
    <Section
      title="Interview rounds"
      id={`rounds-${opp.id}`}
      action={progressLabel ? <span className="text-sm text-muted-foreground">{progressLabel}</span> : null}
    >
      {rounds.length ? (
        <ol className="grid gap-2">
          {rounds.map((round, i) => (
            <li key={round.id} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[auto_1fr_auto_auto] sm:items-end">
              <span className="text-sm font-medium sm:pb-2">Round {i + 1}</span>
              <RoundName round={round} onCommit={(name) => save(rounds.map((r) => (r.id === round.id ? { ...r, name } : r)), `Renamed round to ${name}`)} />
              <Field label="Status">
                {(p) => (
                  <NativeSelect
                    {...p}
                    value={round.status}
                    onChange={(e) =>
                      save(
                        rounds.map((r) => (r.id === round.id ? { ...r, status: e.target.value as RoundStatus } : r)),
                        `${round.name} marked ${e.target.value}`,
                      )
                    }
                  >
                    {ROUND_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s === "upcoming" ? "Upcoming" : s === "done" ? "Done" : "Skipped"}
                      </option>
                    ))}
                  </NativeSelect>
                )}
              </Field>
              <div className="flex gap-1">
                <Button type="button" variant="outline" size="icon" disabled={i === 0} onClick={() => moveRound(i, -1)} aria-label={`Move ${round.name} up`}>
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button type="button" variant="outline" size="icon" disabled={i === rounds.length - 1} onClick={() => moveRound(i, 1)} aria-label={`Move ${round.name} down`}>
                  <ArrowDown aria-hidden="true" />
                </Button>
                <Button type="button" variant="outline" size="icon" onClick={() => save(rounds.filter((r) => r.id !== round.id), `Removed ${round.name}`)} aria-label={`Remove ${round.name}`}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">No rounds yet. Add the steps you expect, like a screen and a panel.</p>
      )}
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const name = newName.trim();
          if (!name) return;
          save([...rounds, { id: newId(), name, status: "upcoming" }], `Added round ${name}`);
          setNewName("");
        }}
      >
        <Field label="New round name" className="min-w-40 flex-1">
          {(p) => <TextInput {...p} value={newName} onChange={(e) => setNewName(e.target.value)} />}
        </Field>
        <Button type="submit" variant="outline" size="lg">
          <Plus aria-hidden="true" />
          Add round
        </Button>
      </form>
    </Section>
  );
}

function RoundName({ round, onCommit }: { round: InterviewRound; onCommit: (name: string) => void }) {
  const [name, setName] = useState(round.name);
  const commit = () => {
    const trimmed = name.trim();
    if (!trimmed) setName(round.name);
    else if (trimmed !== round.name) onCommit(trimmed);
  };
  return (
    <Field label="Round name">
      {(p) => (
        <TextInput
          {...p}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
        />
      )}
    </Field>
  );
}

// ---------------------------------------------------------------------------
// Interviews for this opportunity
// ---------------------------------------------------------------------------

function InterviewsList({ opp, now }: { opp: Opportunity; now: Date }) {
  const doc = useDoc();
  const { guard } = useActions();
  if (!doc) return null;
  const list = interviewsFor(doc, opp.id);
  return (
    <Section title="Interviews" id={`interviews-${opp.id}`}>
      {list.length ? (
        <ul className="grid gap-2">
          {list.map((iv) => {
            const start = new Date(iv.start);
            const round = opp.interviewRounds.find((r) => r.id === iv.roundId);
            const past = start.getTime() < now.getTime();
            return (
              <li key={iv.id} className="grid gap-1.5 rounded-lg border p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{formatDateTimeWithZone(start)}</span>
                  <span className="text-muted-foreground">({relativeTime(start)})</span>
                  <FormatChip format={iv.format} />
                  {past ? <span className="text-xs text-muted-foreground">Past</span> : null}
                </div>
                {round ? <p>Round: {round.name}</p> : null}
                {iv.interviewers.length ? <p>With {iv.interviewers.join(", ")}</p> : null}
                {iv.prepNotes ? <p className="text-muted-foreground">Prep: {iv.prepNotes}</p> : null}
                {iv.outcome ? <p className="text-muted-foreground">Outcome: {iv.outcome}</p> : null}
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => guard((r) => r.deleteInterview(iv.id), () => "Interview removed")}
                  >
                    <Trash2 aria-hidden="true" />
                    Remove interview
                    <span className="sr-only"> on {formatDateTimeWithZone(start)}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No interviews scheduled. Use Schedule interview above when one is booked.</p>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

function ContactsSection({ opp }: { opp: Opportunity }) {
  const doc = useDoc();
  const { guard } = useActions();
  const [adding, setAdding] = useState(false);
  const [existing, setExisting] = useState("");
  if (!doc) return null;
  const linked = opp.contactIds
    .map((id) => doc.contacts.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => !!c);
  const available = doc.contacts.filter((c) => !opp.contactIds.includes(c.id));

  return (
    <Section title="Contacts" id={`contacts-${opp.id}`}>
      {linked.length ? (
        <ul className="grid gap-2">
          {linked.map((c) => (
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{c.name}</p>
                <p className="text-muted-foreground">
                  {CONTACT_TYPE_LABELS[c.type]}
                  {c.title ? ` · ${c.title}` : ""}
                  {c.company ? ` · ${c.company}` : ""}
                </p>
                {c.email ? (
                  <a className="break-all underline underline-offset-2" href={`mailto:${c.email}`}>
                    {c.email}
                  </a>
                ) : null}
              </div>
              <Button variant="ghost" size="sm" onClick={() => guard((r) => r.unlinkContact(opp.id, c.id), () => `Removed ${c.name} from ${opp.company}`)}>
                <X aria-hidden="true" />
                Unlink<span className="sr-only"> {c.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No contacts yet. Add the recruiter or hiring manager so you know who to follow up with.</p>
      )}

      {available.length ? (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!existing) return;
            const c = doc.contacts.find((x) => x.id === existing);
            guard((r) => r.linkContact(opp.id, existing), () => `Linked ${c?.name ?? "contact"}`);
            setExisting("");
          }}
        >
          <Field label="Link an existing contact" className="min-w-48 flex-1">
            {(p) => (
              <NativeSelect {...p} value={existing} onChange={(e) => setExisting(e.target.value)}>
                <option value="">Choose a contact</option>
                {available.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.company ? ` (${c.company})` : ""}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Button type="submit" variant="outline" size="lg" disabled={!existing}>
            Link contact
          </Button>
        </form>
      ) : null}

      {adding ? (
        <NewContactForm opp={opp} onDone={() => setAdding(false)} />
      ) : (
        <div>
          <Button variant="outline" size="lg" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden="true" />
            New contact
          </Button>
        </div>
      )}
    </Section>
  );
}

function NewContactForm({ opp, onDone }: { opp: Opportunity; onDone: () => void }) {
  const { guard } = useActions();
  const [name, setName] = useState("");
  const [type, setType] = useState<ContactType>("recruiter");
  const [title, setTitle] = useState("");
  const [email, setEmail] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="grid gap-3 rounded-lg border p-3"
      aria-label="New contact"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) {
          setError("Enter the contact's name.");
          return;
        }
        guard(
          (r) =>
            r.createContact(
              {
                name: name.trim(),
                type,
                company: opp.company,
                title: title.trim() || undefined,
                email: email.trim() || undefined,
                linkedinUrl: linkedinUrl.trim() || undefined,
              },
              opp.id,
            ),
          () => `Added ${name.trim()}`,
        );
        onDone();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" required error={error}>
          {(p) => <TextInput {...p} autoFocus value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label="Type">
          {(p) => (
            <NativeSelect {...p} value={type} onChange={(e) => setType(e.target.value as ContactType)}>
              {CONTACT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {CONTACT_TYPE_LABELS[t]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Title">{(p) => <TextInput {...p} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
        <Field label="Email">{(p) => <TextInput {...p} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
        <Field label="LinkedIn URL" className="sm:col-span-2">
          {(p) => <TextInput {...p} type="url" value={linkedinUrl} onChange={(e) => setLinkedinUrl(e.target.value)} />}
        </Field>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg">
          Save contact
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Compensation
// ---------------------------------------------------------------------------

function CompSection({ opp }: { opp: Opportunity }) {
  const hidden = useHideComp();
  const { guard } = useActions();
  const c = opp.comp;
  const [rateType, setRateType] = useState<RateType>(c?.rateType ?? "salary");
  const [baseMin, setBaseMin] = useState(c?.baseMin?.toString() ?? "");
  const [baseMax, setBaseMax] = useState(c?.baseMax?.toString() ?? "");
  const [bonus, setBonus] = useState(c?.bonus ?? "");
  const [equity, setEquity] = useState(c?.equity ?? "");
  const [benefitsNotes, setBenefits] = useState(c?.benefitsNotes ?? "");
  const [pto, setPto] = useState(c?.pto ?? "");
  const [postedRange, setPostedRange] = useState(c?.postedRange ?? "");
  const [source, setSource] = useState(c?.source ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  if (hidden) {
    return (
      <Section title="Compensation" id={`comp-${opp.id}`}>
        <p className="text-sm">
          <CompHidden />
        </p>
        <p className="text-sm text-muted-foreground">Turn off Hide comp (Shift+H) to view or edit compensation.</p>
      </Section>
    );
  }

  const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(/[$,\s]/g, "")));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const min = num(baseMin);
    const max = num(baseMax);
    if (min !== undefined && (Number.isNaN(min) || min < 0)) next.baseMin = "Enter a number, like 150000.";
    if (max !== undefined && (Number.isNaN(max) || max < 0)) next.baseMax = "Enter a number, like 180000.";
    if (min !== undefined && max !== undefined && min > max) next.baseMax = "The maximum should be at least the minimum.";
    setErrors(next);
    if (Object.keys(next).length) return;
    const comp: CompPackage = {
      rateType,
      baseMin: min,
      baseMax: max,
      bonus: bonus.trim() || undefined,
      equity: equity.trim() || undefined,
      benefitsNotes: benefitsNotes.trim() || undefined,
      pto: pto.trim() || undefined,
      postedRange: postedRange.trim() || undefined,
      source: source.trim() || undefined,
    };
    guard((r) => r.setComp(opp.id, comp), () => "Compensation saved");
  };

  const summary = compSummary(opp.comp);

  return (
    <Section title="Compensation" id={`comp-${opp.id}`}>
      {summary ? <p className="text-sm font-medium">{summary}</p> : null}
      <form onSubmit={submit} noValidate className="grid gap-3" aria-labelledby={`comp-${opp.id}`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Rate type">
            {(p) => (
              <NativeSelect {...p} value={rateType} onChange={(e) => setRateType(e.target.value as RateType)}>
                {RATE_TYPES.map((r) => (
                  <option key={r} value={r}>
                    {r === "salary" ? "Salary (per year)" : r === "hourly" ? "Hourly" : "Contract (total)"}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Base minimum" error={errors.baseMin} hint={baseMin && !errors.baseMin && num(baseMin) !== undefined && !Number.isNaN(num(baseMin)) ? formatMoney(num(baseMin) as number) : undefined}>
            {(p) => <TextInput {...p} inputMode="numeric" value={baseMin} onChange={(e) => setBaseMin(e.target.value)} />}
          </Field>
          <Field label="Base maximum" error={errors.baseMax}>
            {(p) => <TextInput {...p} inputMode="numeric" value={baseMax} onChange={(e) => setBaseMax(e.target.value)} />}
          </Field>
          <Field label="Bonus">{(p) => <TextInput {...p} value={bonus} onChange={(e) => setBonus(e.target.value)} />}</Field>
          <Field label="Equity">{(p) => <TextInput {...p} value={equity} onChange={(e) => setEquity(e.target.value)} />}</Field>
          <Field label="PTO">{(p) => <TextInput {...p} value={pto} onChange={(e) => setPto(e.target.value)} />}</Field>
          <Field label="Posted range">{(p) => <TextInput {...p} value={postedRange} onChange={(e) => setPostedRange(e.target.value)} />}</Field>
          <Field label="Where this came from">{(p) => <TextInput {...p} value={source} onChange={(e) => setSource(e.target.value)} />}</Field>
          <Field label="Benefits notes" className="sm:col-span-3">
            {(p) => <TextArea {...p} value={benefitsNotes} onChange={(e) => setBenefits(e.target.value)} />}
          </Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {opp.comp ? (
            <Button type="button" variant="outline" size="lg" onClick={() => guard((r) => r.setComp(opp.id, undefined), () => "Compensation cleared")}>
              Clear compensation
            </Button>
          ) : null}
          <Button type="submit" size="lg">
            Save compensation
          </Button>
        </div>
      </form>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Timeline
// ---------------------------------------------------------------------------

function Timeline({ opp }: { opp: Opportunity }) {
  const doc = useDoc();
  const { guard } = useActions();
  if (!doc) return null;
  const events = eventsFor(doc, opp.id);
  return (
    <Section title="Timeline" id={`timeline-${opp.id}`}>
      {events.length ? (
        <ol className="relative grid gap-4 border-l-2 pl-5" aria-label="Events, newest first">
          {events.map((ev) => {
            const d = new Date(ev.date);
            return (
              <li key={ev.id} className="relative grid gap-1 text-sm">
                <span aria-hidden="true" className="absolute -left-[27px] top-1.5 size-3 rounded-full border-2 border-background bg-foreground" />
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">{EVENT_TYPE_LABELS[ev.type]}</span>
                  <time dateTime={ev.date} className="text-muted-foreground">
                    {formatDateTimeWithZone(d)} ({relativeTime(d)})
                  </time>
                  {ev.channel ? <span className="text-muted-foreground">via {ev.channel}</span> : null}
                </div>
                {ev.summary ? <p>{ev.summary}</p> : null}
                <div>
                  <Button variant="ghost" size="xs" className="min-h-6" onClick={() => guard((r) => r.deleteEvent(ev.id), () => "Event deleted")}>
                    <Trash2 aria-hidden="true" />
                    Delete<span className="sr-only"> {EVENT_TYPE_LABELS[ev.type]} event from {formatDate(d)}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">No activity yet. Use Add event to log your application or a recruiter email.</p>
      )}
    </Section>
  );
}

function DangerZone({ opp, onDeleted }: { opp: Opportunity; onDeleted?: () => void }) {
  const { guard } = useActions();
  return (
    <Section title="Delete" id={`delete-${opp.id}`}>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive" size="lg" className="w-fit">
            <Trash2 aria-hidden="true" />
            Delete opportunity
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {opp.company}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the opportunity with its events and interviews. Consider moving it to Closed instead so your
              history stays intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                guard((r) => r.deleteOpportunity(opp.id), () => `Deleted ${opp.company}`);
                onDeleted?.();
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}

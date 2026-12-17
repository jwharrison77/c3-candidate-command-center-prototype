"use client";

import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import {
  CalendarPlus,
  ExternalLink,
  MessageSquarePlus,
  Pause,
  Play,
  Plus,
  Link2,
  Trash2,
  NotebookPen,
  Sparkles,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { LinkFields, LinksDialog, ProfileLinkList, submitLinks } from "@/components/c3/profile-links";
import { linkList, type LinkKind, type ProfileLinks } from "@/lib/links";
import { Button } from "@/components/ui/button";
import { SortableList, arrayMove } from "@/components/c3/sortable-list";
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
  NextMoveBadge,
  CelebrationBadge,
  FormatChip,
  FreshnessBadge,
  HoldBadge,
  StageBadge,
} from "@/components/c3/badges";
import { CompHidden, useHideComp } from "@/components/c3/comp";
import { Field, MoneyInput, NativeSelect, TextArea, TextInput } from "@/components/c3/field";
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
  formatMoneyInput,
  interviewsFor,
  isStale,
  parseDue,
  relativeTime,
  roundProgress,
} from "@/lib/derive";
import {
  BALL_IN_COURT,
  CLOSED_REASONS,
  CONTACT_TYPES,
  NEXT_MOVE_LABELS,
  RATE_TYPES,
  ROUND_STATUSES,
  SOURCES,
  STAGE_IDS,
  WORK_MODES,
  type ClosedReason,
  type CompPackage,
  type Contact,
  type ContactType,
  type InterviewRound,
  type Opportunity,
  type RateType,
  type RoundStatus,
} from "@/lib/schema";
import { newId } from "@/lib/store/repository";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OnboardingChecklist } from "@/components/c3/onboarding/checklist";
import { BenefitsExplainer, BenefitsView } from "@/components/c3/offers/benefits";
import { BenchmarksEditor, PayFairnessCard, WhatChanged } from "@/components/c3/offers/offer-panels";
import { DebriefForm, DebriefSummary } from "@/components/c3/interviews/debrief";
import { checklistProgress, tasksFor } from "@/lib/onboarding/checklist";
import { hasOfferStage } from "@/lib/offers";
import { sensitiveError } from "@/lib/onboarding/sensitive";
import { useActions, useC3, useDoc, useNow } from "@/lib/store/context";

function progressLabelOf(opp: Opportunity): string | null {
  const progress = roundProgress(opp);
  return progress ? `Round ${progress.current} of ${progress.total}` : null;
}

function Section({ title, id, children, action }: { title: string; id: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-5 border-t pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id={id} className="text-xl font-semibold tracking-tight">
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
  initialTab,
}: {
  opportunity: Opportunity;
  /** "onboarding" opens the Onboarding tab, for links from Today. */
  initialTab?: "onboarding";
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
  const [tab, setTab] = useState<string>(initialTab ?? "overview");
  if (!doc) return null;

  const stage = findStage(doc, opp.stageId);
  const stale = isStale(doc, opp, now);
  const onboardingTasks = tasksFor(doc, opp.id);
  const showOnboarding = onboardingTasks.length > 0 || stage?.group === "placed";
  const { done: onboardingDone, total: onboardingTotal } = checklistProgress(doc, opp, now);
  const overview = (
    <>
      <DetailsForm key={opp.id} opp={opp} onStageChange={requestMove} />
      <RoundsEditor key={`rounds-${opp.id}`} opp={opp} progressLabel={progressLabelOf(opp)} />
      <InterviewsList opp={opp} now={now} />
      <ContactsSection opp={opp} />
      <CompSection key={`comp-${opp.id}-${opp.comp ? "y" : "n"}`} opp={opp} />
      <Timeline opp={opp} />
      <DangerZone opp={opp} onDeleted={onDeleted} />
    </>
  );
  const H = headingLevel === 1 ? "h1" : "h2";
  const title = (
    <>
      <span className="block">{opp.company}</span>
      <span className="mt-1 block text-lg font-normal tracking-normal text-muted-foreground">{opp.roleTitle}</span>
    </>
  );

  return (
    <div className="grid min-w-0 gap-8">
      <header className="grid gap-4">
        {TitleSlot ? (
          <TitleSlot className="text-xl font-semibold leading-tight">{title}</TitleSlot>
        ) : (
          <H className="text-3xl font-semibold leading-tight tracking-tight">{title}</H>
        )}
        <div className="flex flex-wrap gap-2">
          {stage ? <StageBadge name={stage.name} group={stage.group} /> : null}
          <NextMoveBadge value={opp.ballInCourt} />
          {stale ? <FreshnessBadge days={daysQuiet(doc, opp, now)} /> : null}
          {opp.onHold ? <HoldBadge /> : null}
          {celebrating.has(opp.id) && stage ? <CelebrationBadge stageName={stage.name} /> : null}
        </div>
        {opp.onHold && opp.onHoldResumeDate ? (
          <p className="text-muted-foreground">On hold until {formatDate(parseDue(opp.onHoldResumeDate))}.</p>
        ) : null}
        {stage?.id === STAGE_IDS.closed && opp.closedReason ? (
          <p className="text-muted-foreground">Closed reason: {opp.closedReason}</p>
        ) : null}
        <div className="flex flex-wrap gap-3 pt-1">
          <Dialog open={eventOpen} onOpenChange={setEventOpen}>
            <DialogTrigger asChild>
              <Button size="default">
                <MessageSquarePlus aria-hidden="true" />
                Add Event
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
              <Button size="default" variant="outline">
                <CalendarPlus aria-hidden="true" />
                Schedule Interview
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
          <Button size="default" variant="outline" aria-pressed={opp.onHold} onClick={() => toggleHold(opp.id, !opp.onHold)}>
            {opp.onHold ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            {opp.onHold ? "Resume (On Hold)" : "Put on Hold"}
          </Button>
          <MoveToMenu opportunity={opp} onMove={requestMove} size="default" />
          {showFullPageLink ? (
            <Button asChild size="default" variant="ghost">
              <Link href={`/opportunity/?id=${opp.id}`}>
                <ExternalLink aria-hidden="true" />
                Open Full Page
              </Link>
            </Button>
          ) : null}
        </div>
        {dialog}
      </header>

      {showOnboarding ? (
        <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-6">
          <TabsList aria-label={`${opp.company} sections`} className="grid h-auto w-full grid-cols-2 sm:inline-flex sm:w-fit">
            <TabsTrigger value="overview" className="min-h-11 px-4">
              Overview
            </TabsTrigger>
            <TabsTrigger value="onboarding" className="min-h-11 px-4">
              Onboarding{onboardingTotal ? ` (${onboardingDone} of ${onboardingTotal})` : ""}
            </TabsTrigger>
          </TabsList>
          <TabsContent value="overview" className="grid min-w-0 gap-8">
            {overview}
          </TabsContent>
          <TabsContent value="onboarding" className="min-w-0">
            <OnboardingChecklist opp={opp} />
          </TabsContent>
        </Tabs>
      ) : (
        overview
      )}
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

function DetailsForm({ opp, onStageChange }: { opp: Opportunity; onStageChange: (opp: Opportunity, stageId: string, reason?: ClosedReason) => void }) {
  const doc = useDoc();
  const { guard } = useActions();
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
    const notesError = sensitiveError(patch.notes);
    if (notesError) {
      setErrors({ notes: notesError });
      document.querySelector<HTMLElement>('[data-detail-field="notes"]')?.focus();
      return;
    }
    let current = opp;
    if (Object.keys(patch).length) {
      const saved = guard(
        (r) => r.updateOpportunity(opp.id, patch as Partial<Opportunity>),
        // A stage change announces the move instead.
        stageChanged ? undefined : (o) => `Saved changes to ${o.company}`,
      );
      if (!saved) return;
      current = saved;
    }
    // Big moves go through the pre-check and, for Offer Accepted, the start details.
    if (stageChanged) onStageChange(current, newStage, (closedReason || opp.closedReason) as ClosedReason | undefined);
    setChanges({});
  };

  return (
    <Section title="Details" id={`details-${opp.id}`}>
      <form onSubmit={submit} noValidate className="grid gap-5" aria-labelledby={`details-${opp.id}`}>
        <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Field label="Company" required error={errors.company}>
            {(p) => <TextInput {...p} data-detail-field="company" value={val("company")} onChange={set("company")} />}
          </Field>
          <Field label="Role Title" required error={errors.roleTitle}>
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
            <Field label="Closed Reason" required error={errors.closedReason}>
              {(p) => (
                <NativeSelect {...p} data-detail-field="closedReason" value={val("closedReason")} onChange={set("closedReason")}>
                  <option value="">Choose a Reason</option>
                  {CLOSED_REASONS.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          ) : null}
          <Field label="Next Move">
            {(p) => (
              <NativeSelect {...p} value={val("ballInCourt")} onChange={set("ballInCourt")}>
                {BALL_IN_COURT.map((v) => (
                  <option key={v} value={v}>
                    {NEXT_MOVE_LABELS[v]}
                  </option>
                ))}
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
            <Field label="ATS Name" hint="For example Greenhouse, Lever or Workday.">
              {(p) => <TextInput {...p} value={val("atsName")} onChange={set("atsName")} />}
            </Field>
          ) : null}
          <Field label="Next Action">
            {(p) => <TextInput {...p} value={val("nextAction")} onChange={set("nextAction")} />}
          </Field>
          <Field label="Next Action Due">
            {(p) => <TextInput {...p} type="date" value={val("nextActionDue").slice(0, 10)} onChange={set("nextActionDue")} />}
          </Field>
          <Field label="Location">
            {(p) => <TextInput {...p} value={val("location")} onChange={set("location")} />}
          </Field>
          <Field label="Work Mode">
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
          <Field label="Resume Version">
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
            <Field label="Resume On Hold On">
              {(p) => (
                <TextInput {...p} type="date" value={val("onHoldResumeDate").slice(0, 10)} onChange={set("onHoldResumeDate")} />
              )}
            </Field>
          ) : null}
          <Field label="Notes" className="sm:col-span-2" error={errors.notes}>
            {(p) => <TextArea {...p} data-detail-field="notes" value={val("notes")} onChange={set("notes")} />}
          </Field>
        </div>
        {opp.jobUrl ? (
          <p className="text-sm">
            <a href={opp.jobUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 underline underline-offset-2">
              View Job Posting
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
            Save Changes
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

  const moveRound = (from: number, to: number) => {
    if (to < 0 || to >= rounds.length || from === to) return;
    save(arrayMove(rounds, from, to), `Moved ${rounds[from].name} to position ${to + 1} of ${rounds.length}`);
  };

  return (
    <Section
      title="Interview rounds"
      id={`rounds-${opp.id}`}
      action={progressLabel ? <span className="text-sm text-muted-foreground">{progressLabel}</span> : null}
    >
      {rounds.length ? (
        <SortableList
          items={rounds}
          listLabel="interview rounds"
          getId={(r) => r.id}
          getLabel={(r, i) => `Round ${i + 1}, ${r.name}`}
          onMove={moveRound}
          getRemove={(round) => ({ onRemove: () => save(rounds.filter((r) => r.id !== round.id), `Removed ${round.name}`) })}
          renderRow={(round, i) => (
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_10rem]">
              <RoundName
                round={round}
                label={`Round ${i + 1} Name`}
                onCommit={(name) => save(rounds.map((r) => (r.id === round.id ? { ...r, name } : r)), `Renamed round to ${name}`)}
              />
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
            </div>
          )}
        />
      ) : (
        <p className="text-muted-foreground">No rounds yet. Add the steps you expect, like a screen and a panel.</p>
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
        <Field label="New Round Name" className="min-w-40 flex-1">
          {(p) => <TextInput {...p} value={newName} onChange={(e) => setNewName(e.target.value)} />}
        </Field>
        <Button type="submit" variant="outline" size="lg">
          <Plus aria-hidden="true" />
          Add Round
        </Button>
      </form>
    </Section>
  );
}

function RoundName({ round, label, onCommit }: { round: InterviewRound; label: string; onCommit: (name: string) => void }) {
  const [name, setName] = useState(round.name);
  const commit = () => {
    const trimmed = name.trim();
    if (!trimmed) setName(round.name);
    else if (trimmed !== round.name) onCommit(trimmed);
  };
  return (
    <Field label={label}>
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
  const [debriefing, setDebriefing] = useState<string | null>(null);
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
              <li key={iv.id} className="grid gap-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{formatDateTimeWithZone(start)}</span>
                  <span className="text-muted-foreground">({relativeTime(start)})</span>
                  <FormatChip format={iv.format} />
                  {past ? <span className="text-sm text-muted-foreground">Past</span> : null}
                </div>
                {round ? <p>Round: {round.name}</p> : null}
                {iv.interviewers.length ? <p>With {iv.interviewers.join(", ")}</p> : null}
                {iv.prepNotes ? <p className="text-muted-foreground">Prep: {iv.prepNotes}</p> : null}
                {iv.outcome ? <p className="text-muted-foreground">Outcome: {iv.outcome}</p> : null}
                {past && debriefing !== iv.id ? <DebriefSummary interview={iv} /> : null}
                {past && debriefing === iv.id ? <DebriefForm interview={iv} onDone={() => setDebriefing(null)} /> : null}
                <div className="flex flex-wrap gap-2">
                  {past && debriefing !== iv.id ? (
                    <Button variant="outline" size="sm" onClick={() => setDebriefing(iv.id)}>
                      <NotebookPen aria-hidden="true" />
                      {iv.debrief ? "Edit Debrief" : "Add Debrief"}
                      <span className="sr-only"> for {formatDateTimeWithZone(start)}</span>
                    </Button>
                  ) : null}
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
        <p className="text-muted-foreground">No interviews scheduled. Use Schedule Interview above when one is booked.</p>
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------

/** A contact's links in one set. LinkedIn is stored on its own, as linkedinUrl. */
const contactLinks = (c: Contact): ProfileLinks => ({ ...c.links, linkedin: c.linkedinUrl });

function splitContactLinks(links: ProfileLinks): Pick<Contact, "linkedinUrl" | "links"> {
  const { linkedin, ...rest } = links;
  return { linkedinUrl: linkedin, links: Object.values(rest).some(Boolean) ? rest : undefined };
}

function ContactsSection({ opp }: { opp: Opportunity }) {
  const doc = useDoc();
  const { guard } = useActions();
  const [adding, setAdding] = useState(false);
  const [existing, setExisting] = useState("");
  const [editing, setEditing] = useState<Contact | null>(null);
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
            <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 rounded-lg border p-4">
              <div className="min-w-0">
                <p className="font-medium">{c.name}</p>
                <p className="text-muted-foreground">
                  {CONTACT_TYPE_LABELS[c.type]}
                  {c.title ? ` · ${c.title}` : ""}
                  {c.company ? ` · ${c.company}` : ""}
                </p>
                {c.email ? (
                  <a className="inline-flex min-h-11 items-center break-all underline underline-offset-2" href={`mailto:${c.email}`}>
                    {c.email}
                  </a>
                ) : null}
                <ProfileLinkList links={linkList(contactLinks(c))} owner={c.name} />
              </div>
              <div className="flex flex-wrap gap-1">
                <Button variant="ghost" size="sm" onClick={() => setEditing(c)}>
                  <Link2 aria-hidden="true" />
                  Edit Links<span className="sr-only"> for {c.name}</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => guard((r) => r.unlinkContact(opp.id, c.id), () => `Removed ${c.name} from ${opp.company}`)}>
                  <X aria-hidden="true" />
                  Unlink<span className="sr-only"> {c.name}</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No contacts yet. Add the recruiter or hiring manager so you know who to follow up with.</p>
      )}

      {editing ? (
        <LinksDialog
          key={editing.id}
          open
          name={editing.name}
          initial={contactLinks(editing)}
          onClose={() => setEditing(null)}
          onSave={(links) => {
            guard((r) => r.updateContact(editing.id, splitContactLinks(links)), () => `Links saved for ${editing.name}`);
            setEditing(null);
          }}
        />
      ) : null}

      {available.length ? (
        <form
          className="grid gap-2 sm:flex sm:items-end"
          onSubmit={(e) => {
            e.preventDefault();
            if (!existing) return;
            const c = doc.contacts.find((x) => x.id === existing);
            guard((r) => r.linkContact(opp.id, existing), () => `Linked ${c?.name ?? "contact"}`);
            setExisting("");
          }}
        >
          <Field label="Link an Existing Contact" className="min-w-0 sm:min-w-48 sm:flex-1">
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
          <Button type="submit" variant="outline" size="lg" disabled={!existing} className="w-fit">
            Link Contact
          </Button>
        </form>
      ) : null}

      {adding ? (
        <NewContactForm opp={opp} onDone={() => setAdding(false)} />
      ) : (
        <div>
          <Button variant="outline" size="lg" onClick={() => setAdding(true)}>
            <UserPlus aria-hidden="true" />
            New Contact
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
  const [links, setLinks] = useState<ProfileLinks>({});
  const [linkErrors, setLinkErrors] = useState<Partial<Record<LinkKind, string>>>({});
  const [error, setError] = useState<string>();
  return (
    <form
      noValidate
      className="grid gap-5 rounded-lg border p-5"
      aria-label="New Contact"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) {
          setError("Enter the contact's name.");
          return;
        }
        setError(undefined);
        const clean = submitLinks(e.currentTarget, links, setLinkErrors);
        if (!clean) return;
        guard(
          (r) =>
            r.createContact(
              {
                name: name.trim(),
                type,
                company: opp.company,
                title: title.trim() || undefined,
                email: email.trim() || undefined,
                ...splitContactLinks(clean),
              },
              opp.id,
            ),
          () => `Added ${name.trim()}`,
        );
        onDone();
      }}
    >
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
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
      </div>
      <LinkFields values={links} errors={linkErrors} onChange={setLinks} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" size="lg">
          Save Contact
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
  const doc = useDoc();
  const { guard } = useActions();
  const [benefitsOpen, setBenefitsOpen] = useState(false);
  const c = opp.comp;
  const [rateType, setRateType] = useState<RateType>(c?.rateType ?? "salary");
  const [baseMin, setBaseMin] = useState(c?.baseMin === undefined ? "" : formatMoneyInput(String(c.baseMin)));
  const [baseMax, setBaseMax] = useState(c?.baseMax === undefined ? "" : formatMoneyInput(String(c.baseMax)));
  const [bonus, setBonus] = useState(c?.bonus ?? "");
  const [equity, setEquity] = useState(c?.equity ?? "");
  const [benefitsNotes, setBenefits] = useState(c?.benefitsNotes ?? "");
  const [pto, setPto] = useState(c?.pto ?? "");
  const [postedRange, setPostedRange] = useState(c?.postedRange ?? "");
  const [source, setSource] = useState(c?.source ?? "");
  const [contractMonths, setContractMonths] = useState(c?.contractMonths?.toString() ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});

  // A link to #comp-<id> (from Compare Pay) scrolls here, and puts the cursor
  // in Contract Length when that's what is missing.
  const sectionId = `comp-${opp.id}`;
  useEffect(() => {
    if (hidden || window.location.hash !== `#${sectionId}`) return;
    requestAnimationFrame(() => {
      document.getElementById(sectionId)?.scrollIntoView({ block: "start" });
      document.querySelector<HTMLInputElement>(`[data-comp-focus="${sectionId}"]`)?.focus({ preventScroll: true });
    });
  }, [hidden, sectionId]);

  if (hidden) {
    return (
      <Section title="Compensation" id={`comp-${opp.id}`}>
        <p className="text-sm">
          <CompHidden />
        </p>
        <p className="text-muted-foreground">Turn off Hide Comp (Shift+H) to view or edit compensation.</p>
        {doc && hasOfferStage(doc, opp) ? <PayFairnessCard opp={opp} hidden /> : null}
      </Section>
    );
  }

  const num = (v: string) => (v.trim() === "" ? undefined : Number(v.replace(/[$,\s]/g, "")));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    const min = num(baseMin);
    const max = num(baseMax);
    if (min !== undefined && (Number.isNaN(min) || min < 0)) next.baseMin = "Enter an amount, like $150,000.";
    if (max !== undefined && (Number.isNaN(max) || max < 0)) next.baseMax = "Enter an amount, like $180,000.";
    if (min !== undefined && max !== undefined && min > max) next.baseMax = "The maximum should be at least the minimum.";
    const months = rateType === "contract" ? num(contractMonths) : opp.comp?.contractMonths;
    if (rateType === "contract" && months !== undefined && (Number.isNaN(months) || months <= 0 || months > 120)) {
      next.contractMonths = "Enter the number of months, from 1 to 120, like 6.";
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    const comp: CompPackage = {
      // Keep pay details set on the Pay page (employment type, time off, benefits and so on).
      ...opp.comp,
      rateType,
      baseMin: min,
      baseMax: max,
      bonus: bonus.trim() || undefined,
      equity: equity.trim() || undefined,
      benefitsNotes: benefitsNotes.trim() || undefined,
      pto: pto.trim() || undefined,
      postedRange: postedRange.trim() || undefined,
      source: source.trim() || undefined,
      contractMonths: months,
    };
    guard((r) => r.setComp(opp.id, comp), () => "Compensation saved");
  };

  const summary = compSummary(opp.comp);

  return (
    <Section title="Compensation" id={`comp-${opp.id}`}>
      {summary ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium">{summary}</p>
          <Button asChild variant="outline" size="lg">
            <Link href={`/pay/#pay-${opp.id}`}>
              <Wallet aria-hidden="true" />
              Compare Pay
            </Link>
          </Button>
        </div>
      ) : null}
      <WhatChanged opp={opp} />
      <PayFairnessCard opp={opp} hidden={false} />
      <form onSubmit={submit} noValidate className="grid gap-5" aria-labelledby={`comp-${opp.id}`}>
        <div className="field-grid grid gap-x-6 gap-y-5 sm:grid-cols-3">
          <Field label="Rate Type" hint={rateType === "contract" ? "Pay for the whole contract. For an hourly contract rate, choose Hourly" : undefined}>
            {(p) => (
              <NativeSelect {...p} value={rateType} onChange={(e) => setRateType(e.target.value as RateType)}>
                {RATE_TYPES.map((r) => (
                  <option key={r} value={r}>
                    {r === "salary" ? "Salary (per Year)" : r === "hourly" ? "Hourly" : "Contract (Total)"}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field label="Base Minimum" error={errors.baseMin}>
            {(p) => <MoneyInput {...p} value={baseMin} onValueChange={setBaseMin} />}
          </Field>
          <Field label="Base Maximum" error={errors.baseMax}>
            {(p) => <MoneyInput {...p} value={baseMax} onValueChange={setBaseMax} />}
          </Field>
          {rateType === "contract" ? (
            <Field label="Contract Length (Months)" hint="Needed to compare a contract total per year" error={errors.contractMonths}>
              {(p) => (
                <TextInput
                  {...p}
                  inputMode="decimal"
                  data-comp-focus={contractMonths ? undefined : sectionId}
                  value={contractMonths}
                  onChange={(e) => setContractMonths(e.target.value)}
                />
              )}
            </Field>
          ) : null}
          <Field label="Bonus">{(p) => <TextInput {...p} value={bonus} onChange={(e) => setBonus(e.target.value)} />}</Field>
          <Field label="Equity">{(p) => <TextInput {...p} value={equity} onChange={(e) => setEquity(e.target.value)} />}</Field>
          <Field label="PTO">{(p) => <TextInput {...p} value={pto} onChange={(e) => setPto(e.target.value)} />}</Field>
          <Field label="Posted Range">{(p) => <TextInput {...p} value={postedRange} onChange={(e) => setPostedRange(e.target.value)} />}</Field>
          <Field label="Where This Came From">{(p) => <TextInput {...p} value={source} onChange={(e) => setSource(e.target.value)} />}</Field>
          <Field label="Benefits Notes" className="sm:col-span-3">
            {(p) => <TextArea {...p} value={benefitsNotes} onChange={(e) => setBenefits(e.target.value)} />}
          </Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          {opp.comp ? (
            <Button type="button" variant="outline" size="lg" onClick={() => guard((r) => r.setComp(opp.id, undefined), () => "Compensation cleared")}>
              Clear Compensation
            </Button>
          ) : null}
          <Button type="submit" size="lg">
            Save Compensation
          </Button>
        </div>
      </form>
      <BenchmarksEditor opp={opp} />
      <div className="grid gap-3">
        {opp.benefits ? <BenefitsView result={opp.benefits} headingLevel={4} /> : null}
        <div>
          <Button variant="outline" size="lg" onClick={() => setBenefitsOpen(true)}>
            <Sparkles aria-hidden="true" />
            Explain My Benefits
          </Button>
        </div>
        {benefitsOpen ? <BenefitsExplainer opp={opp} open onOpenChange={setBenefitsOpen} /> : null}
      </div>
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
        <ol className="relative grid gap-6 border-l-2 pl-6" aria-label="Events, newest first">
          {events.map((ev) => {
            const d = new Date(ev.date);
            return (
              <li key={ev.id} className="relative grid gap-1.5">
                <span aria-hidden="true" className="absolute -left-[31px] top-1.5 size-3 rounded-full border-2 border-background bg-foreground" />
                <span className="font-semibold">{EVENT_TYPE_LABELS[ev.type]}</span>
                <p className="text-sm text-muted-foreground">
                  <time dateTime={ev.date}>
                    {formatDateTimeWithZone(d)} ({relativeTime(d)})
                  </time>
                  {ev.channel ? <span> · via {ev.channel}</span> : null}
                </p>
                {ev.summary ? <p>{ev.summary}</p> : null}
                <div>
                  <Button variant="ghost" size="sm" className="-ml-3 text-muted-foreground" onClick={() => guard((r) => r.deleteEvent(ev.id), () => "Event deleted")}>
                    <Trash2 aria-hidden="true" />
                    Delete<span className="sr-only"> {EVENT_TYPE_LABELS[ev.type]} event from {formatDate(d)}</span>
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-muted-foreground">No activity yet. Use Add Event to log your application or a recruiter email.</p>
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
            Delete Opportunity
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
            <AlertDialogCancel>Keep It</AlertDialogCancel>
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

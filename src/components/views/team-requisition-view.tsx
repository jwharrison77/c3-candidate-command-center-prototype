"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRightLeft, Check, CircleCheck, ClipboardCheck, Hourglass, Link2, Pause, Play, Plus, UserPlus, UserRoundX, UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Pill } from "@/components/c3/badges";
import { Field, NativeSelect, TextInput } from "@/components/c3/field";
import { LinkFields, LinksDialog, ProfileLinkList, submitLinks } from "@/components/c3/profile-links";
import { NotesButton } from "@/components/team/notes";
import { linkList, type LinkKind, type ProfileLinks } from "@/lib/links";
import { formatLongDay, formatShortDay, SectionCard, WorkerPill } from "@/components/team/parts";
import { HealthPill, PriorityPill } from "@/components/team/req-card";
import { backTarget, pageLabel, readNavHistory, subscribeNavHistory, type NavHistory } from "@/lib/nav-history";
import { useC3 } from "@/lib/store/context";
import { candidatesFor, daysInStage, isActiveStage, openings, reqSummary, STALLED_DAYS } from "@/lib/team/derive";
import { addDays } from "@/lib/team/onboarding";
import { isEmail } from "@/lib/team/welcome-email";
import { REQ_STATUS_LABELS, STAGE_LABELS } from "@/lib/team/pipeline";
import { CANDIDATE_SOURCES, PIPELINE_STAGES, type Candidate, type CandidateSource, type CandidateStage, type Requisition } from "@/lib/team/schema";
import { canManagePipeline, canSee } from "@/lib/team/roles";
import { stateName } from "@/lib/team/state-rules";
import { useTeam } from "@/lib/team/store";

const serverHistory = (): NavHistory => ({ current: null, previous: null });

function useBackLink(id: string | null): { href: string; label: string } {
  const history = useSyncExternalStore(subscribeNavHistory, readNavHistory, serverHistory);
  const target = backTarget(history, `/team/requisition/${id ? `?id=${id}` : ""}`);
  const label = target ? pageLabel(target) : null;
  return target && label ? { href: target, label: `Back to ${label}` } : { href: "/team/requisitions/", label: "Back to Requisitions" };
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** /team/requisition/?id=<id>. The id is read in the browser, like the opportunity page. */
export function TeamRequisitionView() {
  const { doc, fullDoc, viewer, today, setReqStatus, addOpening, moveCandidate } = useTeam();
  const { announce } = useC3();
  const id = useSearchParams().get("id");
  const back = useBackLink(id);
  const [adding, setAdding] = useState(false);
  const [hiring, setHiring] = useState<Candidate | null>(null);
  const [justHired, setJustHired] = useState<{
    name: string;
    hireId: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const hireReturn = useRef<HTMLElement | null>(null);

  // After a move the card re-mounts in another column: keep keyboard focus with it.
  useEffect(() => {
    if (!focusId) return;
    document.querySelector<HTMLElement>(`[data-cand-focus="${CSS.escape(focusId)}"]`)?.focus();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot focus request
    setFocusId(null);
  }, [focusId, doc]);

  if (!doc)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading the Hiring Team demo…
      </p>
    );
  const req = id ? doc.requisitions.find((r) => r.id === id) : undefined;

  const backLink = (
    <Link href={back.href} className="inline-flex min-h-11 w-fit items-center gap-1 text-sm underline-offset-2 hover:underline">
      <ArrowLeft aria-hidden="true" className="size-4" />
      {back.label}
    </Link>
  );

  const hidden = !req && id ? fullDoc?.requisitions.find((r) => r.id === id) : undefined;
  if (hidden) {
    return (
      <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-4">
        {backLink}
        <h1 className="text-3xl font-semibold tracking-tight">Not in your requisitions</h1>
        <p>
          {hidden.title} belongs to {viewer.role === "recruiter" ? `recruiter ${hidden.recruiter}` : `hiring manager ${hidden.hiringManager}`}. Switch to HR
          Admin above to see every requisition, or go to your own.
        </p>
        <Button asChild size="lg" className="w-fit">
          <Link href="/team/requisitions/">Go to Requisitions</Link>
        </Button>
      </div>
    );
  }

  if (!req) {
    return (
      <div className="mx-auto grid w-full max-w-5xl grid-cols-[minmax(0,1fr)] gap-4">
        {backLink}
        <h1 className="text-3xl font-semibold tracking-tight">Requisition not found</h1>
        <p>It may have been removed when the demo was reset. Go to Requisitions to choose another one.</p>
        <Button asChild size="lg" className="w-fit">
          <Link href="/team/requisitions/">Go to Requisitions</Link>
        </Button>
      </div>
    );
  }

  const summary = reqSummary(doc, req, today);
  const candidates = candidatesFor(doc, req.id);
  const left = openings(req);
  const manage = canManagePipeline(viewer);

  const requestMove = (c: Candidate, to: CandidateStage) => {
    setError(null);
    if (to === "hired") {
      // The menu skips its own focus return for Hired; the dialog sends focus back to this trigger on cancel.
      hireReturn.current = document.querySelector<HTMLElement>(`[data-cand-focus="${CSS.escape(c.id)}"]`);
      setHiring(c);
      return;
    }
    const r = moveCandidate(c.id, to);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setFocusId(c.id);
    announce(`${c.name} moved to ${STAGE_LABELS[to]}`);
  };

  return (
    <div className="mx-auto grid w-full max-w-6xl grid-cols-[minmax(0,1fr)] gap-6">
      {backLink}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid min-w-0 gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">{req.title}</h1>
          <p className="text-muted-foreground">
            {req.department} · {req.location}
          </p>
          <div className="flex flex-wrap gap-2">
            <HealthPill health={summary.health} />
            <PriorityPill priority={req.priority} />
            <WorkerPill type={req.workerType} />
          </div>
        </div>
        {manage ? (
          <div className="flex flex-wrap gap-2">
            {req.status !== "filled" ? (
              <Button size="lg" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
                <UserPlus aria-hidden="true" />
                Add Candidate
              </Button>
            ) : null}
            <ReqActions
              req={req}
              onStatus={(s) => {
                setReqStatus(req.id, s);
                announce(s === "on-hold" ? "Requisition put on hold" : "Requisition reopened");
              }}
              onAddOpening={() => {
                addOpening(req.id);
                announce("Opening added");
              }}
            />
          </div>
        ) : null}
      </div>

      <dl className="grid grid-cols-2 gap-3 rounded-lg border bg-card p-4 text-sm sm:grid-cols-3 lg:grid-cols-6 md:p-5">
        <Fact label="Status" value={REQ_STATUS_LABELS[req.status]} />
        <Fact label="Open Positions" value={`${left} of ${req.headcount}`} tabular />
        <Fact label="Target Start" value={formatLongDay(req.targetStartDate)} />
        <Fact label="Work State" value={stateName(req.workState)} />
        <Fact label="Days Open" value={String(summary.daysOpen)} tabular />
        <Fact label="Hiring Manager" value={req.hiringManager} />
        <Fact label="Recruiter" value={req.recruiter} />
        <Fact label="Offers Accepted" value={String(req.offersAccepted)} tabular />
        <Fact label="Offers Declined" value={String(req.offersDeclined)} tabular />
        <Fact label="In Pipeline" value={String(summary.active)} tabular />
      </dl>

      <div aria-live="polite" className="empty:hidden">
        {justHired ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-win-bg px-4 py-3 text-win-fg">
            <p className="flex items-center gap-2 font-medium">
              <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
              {justHired.name} is hired. Their onboarding checklist is ready.
            </p>
            <Button asChild variant="outline" size="lg">
              <Link href={`/team/onboarding/#hire-${justHired.hireId}`}>
                <ClipboardCheck aria-hidden="true" />
                Open Checklist
              </Link>
            </Button>
          </div>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="rounded-lg border border-destructive px-4 py-3 font-medium text-destructive">
          {error}
        </p>
      ) : null}

      {adding ? <AddCandidateForm reqId={req.id} onDone={() => setAdding(false)} /> : null}

      <section aria-labelledby="pipeline-h" className="grid gap-4">
        <div className="grid gap-1">
          <h2 id="pipeline-h" className="text-xl font-semibold tracking-tight">
            Candidate pipeline
          </h2>
          <p className="text-sm text-muted-foreground">
            {manage ? "Use Move To on a card to change its stage." : "Read only: the recruiter moves candidates, and you can see where each one stands."} Anyone
            without movement for {STALLED_DAYS} days or more is marked Stalled.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PIPELINE_STAGES.map((stage) => {
            const inStage = candidates.filter((c) => c.stage === stage).sort((a, b) => daysInStage(b, today) - daysInStage(a, today));
            return (
              <section key={stage} aria-labelledby={`col-${stage}`} className="grid content-start gap-3 rounded-lg bg-surface p-3">
                <h3 id={`col-${stage}`} className="flex items-center justify-between font-semibold">
                  {STAGE_LABELS[stage]}
                  <span className="tabular rounded-full bg-card px-2.5 text-sm font-medium">
                    {inStage.length}
                    <span className="sr-only"> {inStage.length === 1 ? "candidate" : "candidates"}</span>
                  </span>
                </h3>
                {inStage.length ? (
                  <ul className="grid gap-2">
                    {inStage.map((c) => (
                      <CandidateCard key={c.id} candidate={c} today={today} canHire={left > 0} onMove={manage ? requestMove : undefined} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted-foreground">No one in {STAGE_LABELS[stage]} yet.</p>
                )}
              </section>
            );
          })}
        </div>
      </section>

      <ClosedCandidates
        candidates={candidates.filter((c) => !isActiveStage(c.stage))}
        today={today}
        canHire={left > 0}
        onMove={manage ? requestMove : undefined}
      />

      <HireDialog
        candidate={hiring}
        req={req}
        today={today}
        returnTo={hireReturn}
        onCancel={() => setHiring(null)}
        onConfirm={(details) => {
          if (!hiring) return;
          const r = moveCandidate(hiring.id, "hired", details);
          setHiring(null);
          if (!r.ok) {
            setError(r.error);
            return;
          }
          setJustHired(r.hire ? { name: hiring.name, hireId: r.hire.id } : null);
          setFocusId(hiring.id);
          announce(`${hiring.name} hired. Onboarding checklist created`);
        }}
      />
    </div>
  );
}

function Fact({ label, value, tabular }: { label: string; value: string; tabular?: boolean }) {
  return (
    <div className="grid content-start gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={tabular ? "tabular font-medium" : "font-medium"}>{value}</dd>
    </div>
  );
}

function ReqActions({ req, onStatus, onAddOpening }: { req: Requisition; onStatus: (s: "open" | "on-hold") => void; onAddOpening: () => void }) {
  return (
    <>
      {req.status === "open" ? (
        <Button variant="outline" size="lg" onClick={() => onStatus("on-hold")}>
          <Pause aria-hidden="true" />
          Put on Hold
        </Button>
      ) : req.status === "on-hold" ? (
        <Button variant="outline" size="lg" onClick={() => onStatus("open")}>
          <Play aria-hidden="true" />
          Reopen
        </Button>
      ) : null}
      <Button variant="outline" size="lg" onClick={onAddOpening}>
        <Plus aria-hidden="true" />
        Add Opening
      </Button>
    </>
  );
}

function StagePill({ candidate, today }: { candidate: Candidate; today: string }) {
  const days = daysInStage(candidate, today);
  if (candidate.stage === "hired")
    return (
      <Pill tone="win" icon={CircleCheck}>
        Hired
      </Pill>
    );
  if (candidate.stage === "not-selected")
    return (
      <Pill tone="chip" icon={UserX}>
        Not Selected
      </Pill>
    );
  if (candidate.stage === "withdrew")
    return (
      <Pill tone="chip" icon={UserRoundX}>
        Withdrew
      </Pill>
    );
  if (days >= STALLED_DAYS) return <Pill tone="stale" icon={Hourglass}>{`Stalled ${plural(days, "Day")}`}</Pill>;
  return (
    <Pill tone="chip" icon={Hourglass}>
      {days === 0 ? "Moved Today" : `${plural(days, "Day")} in Stage`}
    </Pill>
  );
}

function CandidateCard({
  candidate: c,
  today,
  canHire,
  onMove,
  headingLevel = 4,
}: {
  candidate: Candidate;
  today: string;
  canHire: boolean;
  /** Left out when the viewer can't move candidates. */
  onMove?: (c: Candidate, to: CandidateStage) => void;
  headingLevel?: 3 | 4;
}) {
  const { viewer, setCandidateLinks } = useTeam();
  const { announce } = useC3();
  const [editing, setEditing] = useState(false);
  const linksButton = useRef<HTMLButtonElement>(null);
  const Heading = headingLevel === 3 ? "h3" : "h4";
  const checklist = c.stage === "hired" && c.hireId && canSee(viewer, "onboarding");
  const menu = c.stage !== "hired" && onMove;
  const editLinks = canManagePipeline(viewer);
  const links = linkList(c.links);
  return (
    <li className="grid gap-2 rounded-lg border bg-card p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="grid min-w-0 gap-0.5">
          {/* With nothing to press on the card, the name takes focus after a move. */}
          <Heading className="font-semibold break-words" tabIndex={menu || checklist ? undefined : -1} data-cand-focus={menu || checklist ? undefined : c.id}>
            {c.name}
          </Heading>
          <p className="text-sm text-muted-foreground">
            {c.source} · <span className="whitespace-nowrap">Applied {formatShortDay(c.appliedAt)}</span>
          </p>
        </div>
        <div className="flex shrink-0">
          {editLinks ? (
            <Button ref={linksButton} variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Edit links for ${c.name}`} onClick={() => setEditing(true)}>
              <Link2 aria-hidden="true" />
            </Button>
          ) : null}
          {menu ? <CandidateMenu candidate={c} canHire={canHire} onMove={menu} /> : null}
        </div>
      </div>
      <ProfileLinkList links={links} owner={c.name} className="-my-1" />
      {editLinks && editing ? (
        <LinksDialog
          open
          name={c.name}
          initial={c.links ?? {}}
          returnTo={linksButton}
          onClose={() => setEditing(false)}
          onSave={(next) => {
            setCandidateLinks(c.id, next);
            setEditing(false);
            announce(`Links saved for ${c.name}`);
          }}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <StagePill candidate={c} today={today} />
        {checklist ? (
          <Link
            data-cand-focus={c.id}
            href={`/team/onboarding/#hire-${c.hireId}`}
            className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
          >
            Onboarding Checklist<span className="sr-only">: {c.name}</span>
          </Link>
        ) : null}
        <NotesButton subject={{ kind: "candidate", id: c.id }} name={c.name} className="-ml-2" />
      </div>
    </li>
  );
}

const MOVE_GROUPS: { label: string; stages: CandidateStage[] }[] = [
  { label: "Pipeline", stages: [...PIPELINE_STAGES] },
  { label: "Decision", stages: ["hired", "not-selected", "withdrew"] },
];

/** Single-pointer and keyboard way to change a candidate's stage (WCAG 2.5.7). */
function CandidateMenu({ candidate: c, canHire, onMove }: { candidate: Candidate; canHire: boolean; onMove: (c: Candidate, to: CandidateStage) => void }) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openingDialog = useRef(false);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={triggerRef}
          data-cand-focus={c.id}
          variant="ghost"
          size="icon"
          className="shrink-0 text-muted-foreground"
          aria-label={`Move ${c.name} to another stage`}
        >
          <ArrowRightLeft aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64"
        onCloseAutoFocus={(e) => {
          // A moved card re-mounts elsewhere and the page focuses it there.
          // Hired opens a dialog, which takes focus itself.
          if (openingDialog.current || !triggerRef.current?.isConnected) e.preventDefault();
          openingDialog.current = false;
        }}
      >
        <DropdownMenuLabel className="font-semibold">Move To</DropdownMenuLabel>
        {MOVE_GROUPS.map((g) => (
          <DropdownMenuGroup key={g.label}>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-sm text-muted-foreground">{g.label}</DropdownMenuLabel>
            {g.stages.map((s) => {
              const current = s === c.stage;
              const blocked = s === "hired" && !canHire;
              return (
                <DropdownMenuItem
                  key={s}
                  disabled={current || blocked}
                  textValue={STAGE_LABELS[s]}
                  onSelect={() => {
                    openingDialog.current = s === "hired";
                    onMove(c, s);
                  }}
                >
                  {current ? <Check aria-hidden="true" /> : <span aria-hidden="true" className="size-4" />}
                  {STAGE_LABELS[s]}
                  {current ? <span className="sr-only"> (current stage)</span> : null}
                  {blocked ? <span className="text-sm text-muted-foreground"> (No Openings Left)</span> : null}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ClosedCandidates({
  candidates,
  today,
  canHire,
  onMove,
}: {
  candidates: Candidate[];
  today: string;
  canHire: boolean;
  onMove?: (c: Candidate, to: CandidateStage) => void;
}) {
  const order: CandidateStage[] = ["hired", "withdrew", "not-selected"];
  const sorted = [...candidates].sort((a, b) => order.indexOf(a.stage) - order.indexOf(b.stage) || b.stageChangedAt.localeCompare(a.stageChangedAt));
  return (
    <SectionCard
      id="decided"
      title="Hired and closed"
      description="Hired candidates link to their onboarding checklist. Anyone else can be moved back into the pipeline."
    >
      {sorted.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((c) => (
            <CandidateCard key={c.id} candidate={c} today={today} canHire={canHire} onMove={onMove} headingLevel={3} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">No decisions yet. Candidates appear here once they&apos;re hired, not selected or withdraw.</p>
      )}
    </SectionCard>
  );
}

function AddCandidateForm({ reqId, onDone }: { reqId: string; onDone: () => void }) {
  const { addCandidate } = useTeam();
  const { announce } = useC3();
  const [name, setName] = useState("");
  const [source, setSource] = useState<CandidateSource>("Career Site");
  const [error, setError] = useState<string>();
  const [links, setLinks] = useState<ProfileLinks>({});
  const [linkErrors, setLinkErrors] = useState<Partial<Record<LinkKind, string>>>({});

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Enter the candidate's name.");
      (e.currentTarget.elements.namedItem("name") as HTMLElement | null)?.focus();
      return;
    }
    setError(undefined);
    const clean = submitLinks(e.currentTarget, links, setLinkErrors);
    if (!clean) return;
    addCandidate(reqId, name.trim(), source, clean);
    announce(`${name.trim()} added to Applied`);
    onDone();
  };

  return (
    <SectionCard
      id="add-candidate"
      title="Add a candidate"
      description="New candidates start in Applied. Use invented names: this demo is for fictional data only."
    >
      <form onSubmit={submit} noValidate className="grid gap-5">
        <div className="field-grid grid gap-x-6 gap-y-5 sm:grid-cols-2">
          <Field label="Name" required error={error}>
            {(p) => <TextInput {...p} name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus />}
          </Field>
          <Field label="Source">
            {(p) => (
              <NativeSelect {...p} value={source} onChange={(e) => setSource(e.target.value as CandidateSource)}>
                {CANDIDATE_SOURCES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </div>
        <fieldset className="grid min-w-0 gap-3">
          <legend className="mb-1 font-semibold">Profile links (optional)</legend>
          <LinkFields values={links} errors={linkErrors} onChange={setLinks} />
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" size="lg" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" size="lg">
            Add Candidate
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function HireDialog({
  candidate,
  req,
  today,
  returnTo,
  onConfirm,
  onCancel,
}: {
  candidate: Candidate | null;
  req: Requisition;
  today: string;
  returnTo: React.RefObject<HTMLElement | null>;
  onConfirm: (details: { startDate: string; endDate?: string; email?: string }) => void;
  onCancel: () => void;
}) {
  const contractor = req.workerType === "contractor";
  const [startDate, setStartDate] = useState(() => addDays(today, 14));
  const [endDate, setEndDate] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<{
    startDate?: string;
    endDate?: string;
    email?: string;
  }>({});

  const clear = () => {
    setStartDate(addDays(today, 14));
    setEndDate("");
    setEmail("");
    setErrors({});
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!startDate) next.startDate = "Choose a start date.";
    if (contractor && endDate && startDate && endDate <= startDate) next.endDate = "The contract should end after it starts.";
    if (email.trim() && !isEmail(email)) next.email = "Enter an email address, like name@example.com, or leave it empty.";
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first) {
      (e.currentTarget.elements.namedItem(first) as HTMLElement | null)?.focus();
      return;
    }
    onConfirm({
      startDate,
      endDate: contractor && endDate ? endDate : undefined,
      email: email.trim() || undefined,
    });
    clear();
  };

  return (
    <Dialog
      open={!!candidate}
      onOpenChange={(open) => {
        if (!open) {
          clear();
          onCancel();
        }
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (returnTo.current?.isConnected) returnTo.current.focus();
        }}
      >
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Hire {candidate?.name}?</DialogTitle>
            <DialogDescription>
              This fills one opening on {req.title} and creates the {contractor ? "contractor" : "employee"} onboarding checklist, with deadlines counted from
              the start date and {stateName(req.workState)} rules applied.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field label="Start Date" required error={errors.startDate}>
              {(p) => <TextInput {...p} name="startDate" type="date" autoFocus value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
            </Field>
            {contractor ? (
              <Field label="Contract End Date" error={errors.endDate}>
                {(p) => <TextInput {...p} name="endDate" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />}
              </Field>
            ) : null}
            <Field label="Personal Email" hint="For the welcome email before their first day. Use a made-up address in this demo." error={errors.email}>
              {(p) => <TextInput {...p} name="email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />}
            </Field>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => {
                clear();
                onCancel();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" size="lg">
              Hire and Start Onboarding
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

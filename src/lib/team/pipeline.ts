import { openings } from "@/lib/team/derive";
import type { ProfileLinks } from "@/lib/links";
import { createHire } from "@/lib/team/onboarding";
import type { WorkState } from "@/lib/team/state-rules";
import type { Candidate, CandidateSource, CandidateStage, Hire, OnboardingTask, Priority, ReqStatus, Requisition, TeamDoc, WorkerType } from "@/lib/team/schema";

/**
 * Requisition and candidate changes, as pure functions of the document. The
 * store calls these so the rules live in one tested place:
 *
 * - Moving a candidate to Hired needs a start date. It creates the onboarding
 *   record, links it to the candidate, counts an accepted offer, fills one
 *   opening, and marks the requisition filled when the last opening goes.
 * - Withdrawing from the Offer stage counts a declined offer.
 * - A hired candidate doesn't move again: their onboarding record is the
 *   source of truth from then on.
 */

export const STAGE_LABELS: Record<CandidateStage, string> = {
  applied: "Applied",
  screening: "Screening",
  interviewing: "Interviewing",
  offer: "Offer",
  hired: "Hired",
  "not-selected": "Not Selected",
  withdrew: "Withdrew",
};

export const REQ_STATUS_LABELS: Record<ReqStatus, string> = {
  open: "Open",
  "on-hold": "On Hold",
  filled: "Filled",
};
export const PRIORITY_LABELS: Record<Priority, string> = {
  critical: "Critical",
  high: "High",
  normal: "Normal",
};

export interface NewRequisitionInput {
  title: string;
  department: string;
  hiringManager: string;
  recruiter: string;
  location: string;
  workState: WorkState;
  workerType: WorkerType;
  headcount: number;
  priority: Priority;
  targetStartDate: string;
}

export function addRequisition(doc: TeamDoc, input: NewRequisitionInput, id: string, today: string): TeamDoc {
  const r: Requisition = {
    id,
    ...input,
    filled: 0,
    status: "open",
    openedAt: today,
    offersAccepted: 0,
    offersDeclined: 0,
  };
  return { ...doc, requisitions: [r, ...doc.requisitions] };
}

/** Put on hold or reopen. A filled requisition reopens by adding an opening. */
export function setReqStatus(doc: TeamDoc, reqId: string, status: Exclude<ReqStatus, "filled">): TeamDoc {
  return {
    ...doc,
    requisitions: doc.requisitions.map((r) => (r.id === reqId && r.status !== "filled" ? { ...r, status } : r)),
  };
}

export function addOpening(doc: TeamDoc, reqId: string): TeamDoc {
  return {
    ...doc,
    requisitions: doc.requisitions.map((r) =>
      r.id === reqId
        ? {
            ...r,
            headcount: r.headcount + 1,
            status: r.status === "filled" ? "open" : r.status,
          }
        : r,
    ),
  };
}

export function addCandidate(doc: TeamDoc, input: { requisitionId: string; name: string; source: CandidateSource; links?: ProfileLinks }, id: string, today: string): TeamDoc {
  const { links, ...rest } = input;
  const c: Candidate = {
    id,
    ...rest,
    ...(links && Object.values(links).some(Boolean) ? { links } : {}),
    stage: "applied",
    appliedAt: today,
    stageChangedAt: today,
  };
  return { ...doc, candidates: [...doc.candidates, c] };
}

/** Replace a candidate's profile links. Pass links already checked with validateLinks. */
export function setCandidateLinks(doc: TeamDoc, candidateId: string, links: ProfileLinks): TeamDoc {
  const empty = !Object.values(links).some(Boolean);
  return { ...doc, candidates: doc.candidates.map((c) => (c.id !== candidateId ? c : { ...c, links: empty ? undefined : links })) };
}

/** Change one onboarding task by id. */
export function updateTask(doc: TeamDoc, hireId: string, taskId: string, change: (t: OnboardingTask) => OnboardingTask): TeamDoc {
  return { ...doc, hires: doc.hires.map((h) => (h.id !== hireId ? h : { ...h, tasks: h.tasks.map((t) => (t.id !== taskId ? t : change(t))) })) };
}

export interface HireDetails {
  startDate: string;
  /** Contract end, for contractors. */
  endDate?: string;
  /** Personal email, for the welcome email. */
  email?: string;
}

export type MoveResult = { ok: true; doc: TeamDoc; hire?: Hire } | { ok: false; error: string };

export function moveCandidate(doc: TeamDoc, candidateId: string, to: CandidateStage, today: string, hireId: string, details?: HireDetails): MoveResult {
  const c = doc.candidates.find((x) => x.id === candidateId);
  if (!c)
    return {
      ok: false,
      error: "That candidate is no longer in the demo. Reset the demo to start again.",
    };
  const r = doc.requisitions.find((x) => x.id === c.requisitionId);
  if (!r)
    return {
      ok: false,
      error: "That requisition is no longer in the demo. Reset the demo to start again.",
    };
  if (c.stage === to) return { ok: true, doc };
  if (c.stage === "hired")
    return {
      ok: false,
      error: `${c.name} is already hired. Their onboarding checklist is on the Onboarding page.`,
    };

  let requisitions = doc.requisitions;
  let hires = doc.hires;
  let hire: Hire | undefined;
  let linkedHireId: string | undefined;

  if (to === "hired") {
    if (openings(r) === 0)
      return {
        ok: false,
        error: `${r.title} has no openings left. Add an opening first.`,
      };
    if (!details?.startDate)
      return {
        ok: false,
        error: "Choose a start date to create the onboarding checklist.",
      };
    hire = {
      ...createHire(
        {
          name: c.name,
          role: r.title,
          department: r.department,
          manager: r.hiringManager,
          workerType: r.workerType,
          workState: r.workState,
          startDate: details.startDate,
          endDate: r.workerType === "contractor" ? details.endDate : undefined,
          email: details.email || undefined,
        },
        hireId,
        doc.members,
      ),
      requisitionId: r.id,
    };
    hires = [hire, ...hires];
    linkedHireId = hire.id;
    const filled = r.filled + 1;
    requisitions = requisitions.map((x) =>
      x.id === r.id
        ? {
            ...x,
            filled,
            offersAccepted: x.offersAccepted + 1,
            status: filled >= x.headcount ? "filled" : x.status,
          }
        : x,
    );
  } else if (to === "withdrew" && c.stage === "offer") {
    requisitions = requisitions.map((x) => (x.id === r.id ? { ...x, offersDeclined: x.offersDeclined + 1 } : x));
  }

  const candidates = doc.candidates.map((x) =>
    x.id === c.id
      ? {
          ...x,
          stage: to,
          stageChangedAt: today,
          hireId: linkedHireId ?? x.hireId,
        }
      : x,
  );
  return { ok: true, doc: { ...doc, requisitions, candidates, hires }, hire };
}

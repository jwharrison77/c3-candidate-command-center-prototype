"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { readTeamSession, writeTeamSession } from "@/lib/store/storage";
import type { ProfileLinks } from "@/lib/links";
import {
  assignStep as assignStepIn,
  assignTask as assignTaskIn,
  createHire,
  stepById,
  stepProgress,
  toDateString,
  toggleStep as toggleStepIn,
  toggleTaskDone,
  type Completion,
  type NewHireInput,
} from "@/lib/team/onboarding";
import { createNote } from "@/lib/team/notes";
import { actorName } from "@/lib/team/people";
import * as pipeline from "@/lib/team/pipeline";
import type { HireDetails, MoveResult, NewRequisitionInput } from "@/lib/team/pipeline";
import { parseTeamJson, type Note, type NoteSubject, type CandidateSource, type CandidateStage, type Hire, type ReqStatus, type Requisition, type TeamDoc } from "@/lib/team/schema";
import { readViewer, resolveViewer, scopeDoc, serverViewer, subscribeViewer, writeViewer, type Viewer } from "@/lib/team/roles";
import { buildTeamSeed } from "@/lib/team/seed";

/**
 * Hiring Team demo state. Fictional data, kept in sessionStorage so it
 * survives reloads in this tab and disappears when the tab closes. It never
 * touches the person's own candidate data.
 */

interface TeamContextValue {
  /** The document as the current role sees it. Views read this. */
  doc: TeamDoc | null;
  /** Everything, regardless of role: for telling "not found" from "not in your view". */
  fullDoc: TeamDoc | null;
  viewer: Viewer;
  setViewer: (v: Viewer) => void;
  today: string;
  toggleTask: (hireId: string, taskId: string) => { done: boolean; title: string } | null;
  toggleCompliance: (id: string) => { done: boolean; title: string } | null;
  /** Check a step off or on. Says whether that finished the whole task. */
  toggleStep: (hireId: string, taskId: string, stepId: string) => { done: boolean; title: string; task: string; taskDone: boolean; left: number } | null;
  assignStep: (hireId: string, taskId: string, stepId: string, assignee: string) => void;
  assignTask: (hireId: string, taskId: string, assignee: string) => void;
  setCandidateLinks: (candidateId: string, links: ProfileLinks) => void;
  /** Post a note as the current viewer. Mentions are read from the text. */
  addNote: (subject: NoteSubject, body: string, share?: boolean) => Note | null;
  addHire: (input: NewHireInput) => Hire;
  addRequisition: (input: NewRequisitionInput) => Requisition | null;
  setReqStatus: (reqId: string, status: Exclude<ReqStatus, "filled">) => void;
  addOpening: (reqId: string) => void;
  addCandidate: (requisitionId: string, name: string, source: CandidateSource, links?: ProfileLinks) => void;
  moveCandidate: (candidateId: string, to: CandidateStage, details?: HireDetails) => MoveResult;
  reset: () => void;
}

const TeamContext = createContext<TeamContextValue | null>(null);

function newId(prefix = "hire"): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? `${prefix}-${crypto.randomUUID()}` : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function TeamProvider({ children }: { children: ReactNode }) {
  const [doc, setDoc] = useState<TeamDoc | null>(null);
  const [today, setToday] = useState(() => toDateString(new Date()));

  // Session storage only exists in the browser, so load after hydration.
  useEffect(() => {
    const raw = readTeamSession();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read from browser storage after hydration
    setDoc((raw && parseTeamJson(raw)) || buildTeamSeed(new Date()));
    setToday(toDateString(new Date()));
  }, []);

  useEffect(() => {
    if (doc) writeTeamSession(JSON.stringify(doc));
  }, [doc]);

  const storedViewer = useSyncExternalStore(subscribeViewer, readViewer, serverViewer);
  const viewer = useMemo(() => (doc ? resolveViewer(doc, storedViewer) : storedViewer), [doc, storedViewer]);

  /** Who is checking something off right now, and when. */
  const completion = useCallback((d: TeamDoc): Completion => ({ by: actorName(d, viewer), at: new Date().toISOString(), on: today }), [viewer, today]);

  const toggleTask = useCallback(
    (hireId: string, taskId: string) => {
      const task = doc?.hires.find((h) => h.id === hireId)?.tasks.find((t) => t.id === taskId);
      if (!doc || !task || task.steps?.length) return null;
      setDoc(pipeline.updateTask(doc, hireId, taskId, (t) => toggleTaskDone(t, completion(doc))));
      return { done: !task.doneAt, title: task.title };
    },
    [doc, completion],
  );

  const toggleCompliance = useCallback(
    (id: string) => {
      const item = doc?.compliance.find((c) => c.id === id);
      if (!doc || !item) return null;
      const done = !item.doneAt;
      setDoc({ ...doc, compliance: doc.compliance.map((c) => (c.id !== id ? c : { ...c, doneAt: done ? today : undefined })) });
      return { done, title: item.title };
    },
    [doc, today],
  );

  const toggleStep = useCallback(
    (hireId: string, taskId: string, stepId: string) => {
      const task = doc?.hires.find((h) => h.id === hireId)?.tasks.find((t) => t.id === taskId);
      const step = task && stepById(task, stepId);
      if (!doc || !task || !step) return null;
      const next = toggleStepIn(task, stepId, completion(doc));
      setDoc(pipeline.updateTask(doc, hireId, taskId, () => next));
      const p = stepProgress(next);
      return { done: !step.doneAt, title: step.title, task: task.title, taskDone: !!next.doneAt, left: p.total - p.done };
    },
    [doc, completion],
  );

  const assignTask = useCallback(
    (hireId: string, taskId: string, assignee: string) => setDoc((d) => (d ? pipeline.updateTask(d, hireId, taskId, (t) => assignTaskIn(t, assignee)) : d)),
    [],
  );

  const assignStep = useCallback(
    (hireId: string, taskId: string, stepId: string, assignee: string) =>
      setDoc((d) => (d ? pipeline.updateTask(d, hireId, taskId, (t) => assignStepIn(t, stepId, assignee)) : d)),
    [],
  );

  const addNote = useCallback(
    (subject: NoteSubject, body: string, share?: boolean) => {
      if (!doc || !body.trim()) return null;
      const note = createNote(doc, { subject, author: actorName(doc, viewer), body, share }, newId("note"), new Date().toISOString());
      setDoc({ ...doc, notes: [...doc.notes, note] });
      return note;
    },
    [doc, viewer],
  );

  const setCandidateLinks = useCallback((candidateId: string, links: ProfileLinks) => setDoc((d) => (d ? pipeline.setCandidateLinks(d, candidateId, links) : d)), []);

  const addHire = useCallback(
    (input: NewHireInput) => {
      if (!doc) throw new Error("The demo is still loading");
      const created = createHire(input, newId(), doc.members);
      setDoc((d) => (d ? { ...d, hires: [created, ...d.hires] } : d));
      return created;
    },
    [doc],
  );

  const addRequisition = useCallback(
    (input: NewRequisitionInput) => {
      if (!doc) return null;
      const next = pipeline.addRequisition(doc, input, newId("req"), today);
      setDoc(next);
      return next.requisitions[0];
    },
    [doc, today],
  );

  const setReqStatus = useCallback((reqId: string, status: Exclude<ReqStatus, "filled">) => setDoc((d) => (d ? pipeline.setReqStatus(d, reqId, status) : d)), []);

  const addOpening = useCallback((reqId: string) => setDoc((d) => (d ? pipeline.addOpening(d, reqId) : d)), []);

  const addCandidate = useCallback(
    (requisitionId: string, name: string, source: CandidateSource, links?: ProfileLinks) =>
      setDoc((d) => (d ? pipeline.addCandidate(d, { requisitionId, name, source, links }, newId("cand"), today) : d)),
    [today],
  );

  const moveCandidate = useCallback(
    (candidateId: string, to: CandidateStage, details?: HireDetails): MoveResult => {
      if (!doc) return { ok: false, error: "The demo is still loading. Try again in a moment." };
      const result = pipeline.moveCandidate(doc, candidateId, to, today, newId(), details);
      if (result.ok) setDoc(result.doc);
      return result;
    },
    [doc, today],
  );

  const reset = useCallback(() => setDoc(buildTeamSeed(new Date())), []);

  const scoped = useMemo(() => (doc ? scopeDoc(doc, viewer) : null), [doc, viewer]);
  const setViewer = useCallback((v: Viewer) => writeViewer(v), []);

  const value = useMemo(
    () => ({ doc: scoped, fullDoc: doc, viewer, setViewer, today, toggleTask, toggleCompliance, toggleStep, assignStep, assignTask, setCandidateLinks, addNote, addHire, addRequisition, setReqStatus, addOpening, addCandidate, moveCandidate, reset }),
    [scoped, doc, viewer, setViewer, today, toggleTask, toggleCompliance, toggleStep, assignStep, assignTask, setCandidateLinks, addNote, addHire, addRequisition, setReqStatus, addOpening, addCandidate, moveCandidate, reset],
  );
  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam(): TeamContextValue {
  const ctx = useContext(TeamContext);
  if (!ctx) throw new Error("useTeam must be used inside <TeamProvider>");
  return ctx;
}

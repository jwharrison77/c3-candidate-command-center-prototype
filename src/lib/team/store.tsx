"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { readTeamSession, writeTeamSession } from "@/lib/store/storage";
import { createHire, toDateString, type NewHireInput } from "@/lib/team/onboarding";
import * as pipeline from "@/lib/team/pipeline";
import type { HireDetails, MoveResult, NewRequisitionInput } from "@/lib/team/pipeline";
import { parseTeamJson, type CandidateSource, type CandidateStage, type Hire, type ReqStatus, type Requisition, type TeamDoc } from "@/lib/team/schema";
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
  addHire: (input: NewHireInput) => Hire;
  addRequisition: (input: NewRequisitionInput) => Requisition | null;
  setReqStatus: (reqId: string, status: Exclude<ReqStatus, "filled">) => void;
  addOpening: (reqId: string) => void;
  addCandidate: (requisitionId: string, name: string, source: CandidateSource) => void;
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

  const toggleTask = useCallback(
    (hireId: string, taskId: string) => {
      const task = doc?.hires.find((h) => h.id === hireId)?.tasks.find((t) => t.id === taskId);
      if (!doc || !task) return null;
      const done = !task.doneAt;
      setDoc({
        ...doc,
        hires: doc.hires.map((h) =>
          h.id !== hireId ? h : { ...h, tasks: h.tasks.map((t) => (t.id !== taskId ? t : { ...t, doneAt: done ? today : undefined })) },
        ),
      });
      return { done, title: task.title };
    },
    [doc, today],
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

  const addHire = useCallback(
    (input: NewHireInput) => {
      const created = createHire(input, newId());
      setDoc((d) => (d ? { ...d, hires: [created, ...d.hires] } : d));
      return created;
    },
    [],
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
    (requisitionId: string, name: string, source: CandidateSource) =>
      setDoc((d) => (d ? pipeline.addCandidate(d, { requisitionId, name, source }, newId("cand"), today) : d)),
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

  const storedViewer = useSyncExternalStore(subscribeViewer, readViewer, serverViewer);
  const viewer = useMemo(() => (doc ? resolveViewer(doc, storedViewer) : storedViewer), [doc, storedViewer]);
  const scoped = useMemo(() => (doc ? scopeDoc(doc, viewer) : null), [doc, viewer]);
  const setViewer = useCallback((v: Viewer) => writeViewer(v), []);

  const value = useMemo(
    () => ({ doc: scoped, fullDoc: doc, viewer, setViewer, today, toggleTask, toggleCompliance, addHire, addRequisition, setReqStatus, addOpening, addCandidate, moveCandidate, reset }),
    [scoped, doc, viewer, setViewer, today, toggleTask, toggleCompliance, addHire, addRequisition, setReqStatus, addOpening, addCandidate, moveCandidate, reset],
  );
  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam(): TeamContextValue {
  const ctx = useContext(TeamContext);
  if (!ctx) throw new Error("useTeam must be used inside <TeamProvider>");
  return ctx;
}

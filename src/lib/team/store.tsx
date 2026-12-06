"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { readTeamSession, writeTeamSession } from "@/lib/store/storage";
import { createHire, toDateString, type NewHireInput } from "@/lib/team/onboarding";
import { parseTeamJson, type Hire, type TeamDoc } from "@/lib/team/schema";
import { buildTeamSeed } from "@/lib/team/seed";

/**
 * Hiring Team demo state. Fictional data, kept in sessionStorage so it
 * survives reloads in this tab and disappears when the tab closes. It never
 * touches the person's own candidate data.
 */

interface TeamContextValue {
  doc: TeamDoc | null;
  today: string;
  toggleTask: (hireId: string, taskId: string) => { done: boolean; title: string } | null;
  toggleCompliance: (id: string) => { done: boolean; title: string } | null;
  addHire: (input: NewHireInput) => Hire;
  reset: () => void;
}

const TeamContext = createContext<TeamContextValue | null>(null);

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `hire-${Date.now()}`;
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

  const reset = useCallback(() => setDoc(buildTeamSeed(new Date())), []);

  const value = useMemo(() => ({ doc, today, toggleTask, toggleCompliance, addHire, reset }), [doc, today, toggleTask, toggleCompliance, addHire, reset]);
  return <TeamContext.Provider value={value}>{children}</TeamContext.Provider>;
}

export function useTeam(): TeamContextValue {
  const ctx = useContext(TeamContext);
  if (!ctx) throw new Error("useTeam must be used inside <TeamProvider>");
  return ctx;
}

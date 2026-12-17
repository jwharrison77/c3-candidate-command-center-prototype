"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { CELEBRATION_STAGES } from "@/lib/derive";
import { NEXT_MOVE_LABELS, parseDocumentJson, type C3Document, type ClosedReason } from "@/lib/schema";
import { buildSeed } from "@/lib/seed";
import { Repository, type LoadState } from "./repository";
import {
  createLocalDocumentStore,
  createMemoryDocumentStore,
  onExternalDocumentChange,
  readDemoSession,
  readPrefs,
  writeDemoSession,
  writePrefs,
  type ThemePreference,
} from "./storage";

export type CommandMode = "root" | "new-opportunity" | "log-event" | "schedule-interview";

interface C3ContextValue {
  repo: Repository | null;
  state: LoadState | null;
  isDemo: boolean;
  enterDemo: () => void;
  exitDemo: () => void;
  resetDemo: () => void;
  theme: ThemePreference;
  setTheme: (t: ThemePreference) => void;
  lastExportAt: string | undefined;
  markExported: () => void;
  railCollapsed: boolean;
  setRailCollapsed: (collapsed: boolean) => void;
  /** Announce a message in the polite live region (and the visible status toast). */
  announce: (message: string) => void;
  message: { text: string; id: number } | null;
  celebrating: ReadonlySet<string>;
  celebrate: (opportunityId: string) => void;
  command: { open: boolean; mode: CommandMode; opportunityId?: string };
  openCommand: (mode?: CommandMode, opportunityId?: string) => void;
  closeCommand: () => void;
}

const C3Context = createContext<C3ContextValue | null>(null);

function applyTheme(theme: ThemePreference) {
  const dark =
    theme === "dark" ||
    (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
}

function demoRequestedByUrl(): boolean {
  return new URLSearchParams(window.location.search).get("demo") === "1";
}

function removeDemoParam() {
  const url = new URL(window.location.href);
  if (url.searchParams.has("demo")) {
    url.searchParams.delete("demo");
    window.history.replaceState(window.history.state, "", url.toString());
  }
}

export function C3Provider({ children }: { children: ReactNode }) {
  const [repo, setRepo] = useState<Repository | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [theme, setThemeState] = useState<ThemePreference>("system");
  const [lastExportAt, setLastExportAt] = useState<string | undefined>();
  const [railCollapsed, setRailCollapsedState] = useState(false);
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);
  const [celebrating, setCelebrating] = useState<ReadonlySet<string>>(new Set());
  const [command, setCommand] = useState<C3ContextValue["command"]>({ open: false, mode: "root" });
  const seedJson = useRef<string | null>(null);
  const messageId = useRef(0);

  const startDemo = useCallback(() => {
    writeDemoSession(true);
    seedJson.current = JSON.stringify(buildSeed(new Date()));
    setRepo(new Repository(createMemoryDocumentStore(seedJson.current)));
    setIsDemo(true);
  }, []);

  // Client-only initialisation: storage doesn't exist during the static build,
  // so this must run after hydration. Reading an external system on mount is
  // the intended use of an effect here.
  useEffect(() => {
    const prefs = readPrefs();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time sync from browser storage after hydration
    setThemeState(prefs.theme);
    setLastExportAt(prefs.lastExportAt);
    setRailCollapsedState(prefs.railCollapsed === true);
    if (demoRequestedByUrl() || readDemoSession()) startDemo();
    else setRepo(new Repository(createLocalDocumentStore()));
  }, [startDemo]);

  // Keep other tabs' saves in sync (local mode only).
  useEffect(() => {
    if (!repo || repo.storeKind !== "local") return;
    return onExternalDocumentChange(() => repo.reload());
  }, [repo]);

  // Follow the OS theme while the preference is "system".
  useEffect(() => {
    applyTheme(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyTheme("system");
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [theme]);

  const subscribe = useCallback(
    (cb: () => void) => (repo ? repo.subscribe(cb) : () => {}),
    [repo],
  );
  const getSnapshot = useCallback(() => (repo ? repo.getState() : null), [repo]);
  const state = useSyncExternalStore(subscribe, getSnapshot, () => null);

  const announce = useCallback((text: string) => {
    messageId.current += 1;
    setMessage({ text, id: messageId.current });
  }, []);

  const value = useMemo<C3ContextValue>(
    () => ({
      repo,
      state,
      isDemo,
      enterDemo: () => {
        startDemo();
        announce("Demo mode on. Changes aren't saved.");
      },
      exitDemo: () => {
        writeDemoSession(false);
        removeDemoParam();
        seedJson.current = null;
        setRepo(new Repository(createLocalDocumentStore()));
        setIsDemo(false);
        announce("Demo mode off. Showing your saved data.");
      },
      resetDemo: () => {
        if (!repo || !seedJson.current) return;
        const parsed = parseDocumentJson(seedJson.current);
        if (parsed.ok) repo.replaceDocument(parsed.doc);
        announce("Demo data reset.");
      },
      theme,
      setTheme: (t) => {
        setThemeState(t);
        // Demo mode never writes to localStorage, not even preferences.
        if (!isDemo) writePrefs({ ...readPrefs(), theme: t });
      },
      lastExportAt,
      markExported: () => {
        if (isDemo) return;
        const at = new Date().toISOString();
        setLastExportAt(at);
        writePrefs({ ...readPrefs(), lastExportAt: at });
      },
      railCollapsed,
      setRailCollapsed: (collapsed) => {
        setRailCollapsedState(collapsed);
        // The data attribute drives the layout (also set before hydration by themeBootScript).
        if (collapsed) document.documentElement.dataset.rail = "collapsed";
        else delete document.documentElement.dataset.rail;
        if (!isDemo) writePrefs({ ...readPrefs(), railCollapsed: collapsed || undefined });
      },
      announce,
      message,
      celebrating,
      celebrate: (id) => {
        setCelebrating((prev) => new Set(prev).add(id));
        window.setTimeout(() => {
          setCelebrating((prev) => {
            const next = new Set(prev);
            next.delete(id);
            return next;
          });
        }, 6000);
      },
      command,
      openCommand: (mode = "root", opportunityId) => setCommand({ open: true, mode, opportunityId }),
      closeCommand: () => setCommand((c) => ({ ...c, open: false })),
    }),
    [repo, state, isDemo, startDemo, theme, lastExportAt, railCollapsed, announce, message, celebrating, command],
  );

  return <C3Context.Provider value={value}>{children}</C3Context.Provider>;
}

export function useC3(): C3ContextValue {
  const ctx = useContext(C3Context);
  if (!ctx) throw new Error("useC3 must be used inside <C3Provider>");
  return ctx;
}

/** The ready document, or null while loading / when stored data is corrupt. */
export function useDoc(): C3Document | null {
  const { state } = useC3();
  return state?.status === "ready" ? state.doc : null;
}

/**
 * Mutations with user feedback. Every write goes through the repository; this
 * hook adds announcements, celebrations and plain-language error handling.
 */
export function useActions() {
  const { repo, announce, celebrate } = useC3();

  return useMemo(() => {
    const guard = <T,>(fn: (r: Repository) => T, success?: (result: T) => string): T | undefined => {
      if (!repo) return undefined;
      try {
        const result = fn(repo);
        if (success) announce(success(result));
        return result;
      } catch (err) {
        announce(err instanceof Error ? err.message : "Something went wrong. Nothing was changed.");
        return undefined;
      }
    };

    return {
      repo,
      guard,
      move: (id: string, stageId: string, reason?: ClosedReason) =>
        guard(
          (r) => r.moveOpportunity(id, stageId, reason),
          ({ opportunity, from, to, nextMoveSetTo }) => {
            if (CELEBRATION_STAGES.has(to.id) && from?.id !== to.id) celebrate(opportunity.id);
            const moved = `${opportunity.company} moved to ${to.name}`;
            return nextMoveSetTo ? `${moved}. Next Move set to ${NEXT_MOVE_LABELS[nextMoveSetTo]}` : moved;
          },
        ),
      toggleHold: (id: string, onHold: boolean, resumeDate?: string) =>
        guard(
          (r) => r.setOnHold(id, onHold, resumeDate),
          (o) => (o.onHold ? `${o.company} is on hold` : `${o.company} is no longer on hold`),
        ),
      announce,
    };
  }, [repo, announce, celebrate]);
}

/** Current time, refreshed every minute, for relative labels and freshness. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

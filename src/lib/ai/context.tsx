"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { format } from "date-fns";
import { ask, type AssistantTurn } from "@/lib/ai/agent";
import { AI_ERROR_MESSAGES, AiError, anthropicTransport, testConnection, toAiError, type AiErrorKind, type AiTransport, type BetaMessageParam } from "@/lib/ai/client";
import { demoTransport } from "@/lib/ai/demo-fixtures";
import { PIN_LIMIT, addLogEntry, parseAiState, parseLog, setOutcome, type AiState, type LogEntry, type Outcome } from "@/lib/ai/log";
import { describeOp } from "@/lib/ai/tools/write";
import type { ReportSpec } from "@/lib/ai/tools/report";
import { useC3, useDoc } from "@/lib/store/context";
import { createLocalAiStore, createMemoryAiStore, readPrefs, writePrefs, type AiStore } from "@/lib/store/storage";

/**
 * Ask C3 state: whether a key is set (never the key itself), the model, the
 * conversation, pinned reports, the audit's last run and the activity log.
 * Components read and change these through this hook, never storage.
 */

export type ChatItem =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; turn: AssistantTurn; logId: string }
  | { id: string; role: "error"; kind: AiErrorKind; message: string; prompt: string };

interface AiContextValue {
  ready: boolean;
  hasKey: boolean;
  /** Demo mode uses canned answers and never calls the network. */
  isDemo: boolean;
  /** Ask C3 can run: a key is set, or demo mode is on. */
  available: boolean;
  model: string;
  saveKey: (key: string) => void;
  removeKey: () => void;
  setModel: (model: string) => void;
  /** The transport for a request right now, or null with no key. */
  transport: () => AiTransport | null;
  /** Check a key (the one typed, or the saved one) and the model, without spending tokens. */
  checkConnection: (typedKey?: string) => ReturnType<typeof testConnection> | Promise<{ ok: false; error: AiError }>;

  panelOpen: boolean;
  openAsk: (prompt?: string) => void;
  closeAsk: () => void;
  items: ChatItem[];
  pending: boolean;
  progress: string | null;
  /** Resolves false when the request failed, so the panel can keep the typed text. */
  send: (prompt: string) => Promise<boolean>;
  clearConversation: () => void;

  log: LogEntry[];
  addLog: (entry: Omit<LogEntry, "id" | "at">) => string;
  setLogOutcome: (id: string, outcome: Outcome) => void;
  clearLog: () => void;

  pinned: AiState["pinned"];
  pin: (spec: ReportSpec) => boolean;
  unpin: (id: string) => void;

  lastAuditAt?: string;
  lastAuditDay?: string;
  markAuditRun: (at: Date) => void;

  singleKeyShortcuts: boolean;
  setSingleKeyShortcuts: (on: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
}

const AiContext = createContext<AiContextValue | null>(null);

const newId = () => crypto.randomUUID();

export function AiProvider({ children }: { children: ReactNode }) {
  const { isDemo, announce } = useC3();
  const doc = useDoc();
  const store = useRef<AiStore | null>(null);
  const [ready, setReady] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [state, setState] = useState<AiState>(() => parseAiState(null));
  const [log, setLog] = useState<LogEntry[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [items, setItems] = useState<ChatItem[]>([]);
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [singleKeyShortcuts, setSingleKeys] = useState(true);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const history = useRef<BetaMessageParam[]>([]);

  // Storage exists only in the browser, so load after hydration. Demo mode gets
  // a memory store: nothing is written, and no key is ever used.
  useEffect(() => {
    const s = isDemo ? createMemoryAiStore() : createLocalAiStore();
    store.current = s;
    /* eslint-disable react-hooks/set-state-in-effect -- one-time sync from browser storage */
    setHasKey(!!s.readKey());
    setState(parseAiState(s.readState()));
    setLog(parseLog(s.readLog()));
    setSingleKeys(readPrefs().singleKeyShortcuts !== false);
    setItems([]);
    setReady(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    history.current = [];
  }, [isDemo]);

  const saveState = useCallback((next: AiState) => {
    setState(next);
    store.current?.writeState(JSON.stringify(next));
  }, []);

  const saveLog = useCallback((next: LogEntry[]) => {
    setLog(next);
    store.current?.writeLog(next.length ? JSON.stringify(next) : null);
  }, []);

  const transport = useCallback((): AiTransport | null => {
    if (isDemo) return demoTransport({ delayMs: 350 });
    const key = store.current?.readKey();
    return key ? anthropicTransport(key, state.model) : null;
  }, [isDemo, state.model]);

  const addLog = useCallback(
    (entry: Omit<LogEntry, "id" | "at">) => {
      const id = newId();
      // Read the latest stored log, so two quick requests don't overwrite each other.
      const current = parseLog(store.current?.readLog() ?? null);
      saveLog(addLogEntry(current, { ...entry, id, at: new Date().toISOString() }));
      return id;
    },
    [saveLog],
  );

  const send = useCallback(
    async (raw: string) => {
      const prompt = raw.trim();
      if (!prompt || pending || !doc) return false;
      const t = transport();
      setItems((prev) => [...prev, { id: newId(), role: "user", text: prompt }]);
      if (!t) {
        setItems((prev) => [...prev, { id: newId(), role: "error", kind: "no-key", message: AI_ERROR_MESSAGES["no-key"], prompt }]);
        return false;
      }
      setPending(true);
      setProgress(null);
      try {
        const { turn, history: next } = await ask({
          doc,
          now: new Date(),
          hideComp: doc.workspace.settings.hideComp,
          transport: t,
          history: history.current,
          prompt,
          onProgress: setProgress,
        });
        history.current = next;
        const logId = addLog({
          kind: "ask",
          prompt,
          tools: turn.toolCalls.map((c) => c.name),
          proposals: turn.ops.length ? [{ summary: turn.ops.map((op) => describeOp(doc, op).title).join("; "), outcome: "shown" }] : [],
        });
        setItems((prev) => [...prev, { id: newId(), role: "assistant", turn, logId }]);
        return true;
      } catch (err) {
        const e = toAiError(err);
        addLog({ kind: "ask", prompt, tools: [], proposals: [], error: e.message });
        setItems((prev) => [...prev, { id: newId(), role: "error", kind: e.kind, message: e.message, prompt }]);
        return false;
      } finally {
        setPending(false);
        setProgress(null);
      }
    },
    [pending, doc, transport, addLog],
  );

  const value = useMemo<AiContextValue>(
    () => ({
      ready,
      hasKey,
      isDemo,
      available: isDemo || hasKey,
      model: state.model,
      saveKey: (key) => {
        if (isDemo) return;
        store.current?.writeKey(key.trim());
        setHasKey(true);
        history.current = [];
      },
      removeKey: () => {
        store.current?.writeKey(null);
        setHasKey(false);
      },
      setModel: (model) => saveState({ ...state, model: model.trim() || state.model }),
      transport,
      checkConnection: (typedKey) => {
        const key = typedKey?.trim() || store.current?.readKey();
        if (!key) return Promise.resolve({ ok: false as const, error: new AiError("no-key", AI_ERROR_MESSAGES["no-key"]) });
        return testConnection(key, state.model);
      },

      panelOpen,
      openAsk: (prompt) => {
        setPanelOpen(true);
        // From the command bar ("Ask C3: ..."): send it straight away.
        if (prompt?.trim()) void send(prompt);
      },
      closeAsk: () => setPanelOpen(false),
      items,
      pending,
      progress,
      send,
      clearConversation: () => {
        setItems([]);
        history.current = [];
        announce("Conversation cleared");
      },

      log,
      addLog,
      setLogOutcome: (id, outcome) => saveLog(setOutcome(parseLog(store.current?.readLog() ?? null), id, outcome)),
      clearLog: () => saveLog([]),

      pinned: state.pinned,
      pin: (spec) => {
        if (state.pinned.length >= PIN_LIMIT) return false;
        saveState({ ...state, pinned: [...state.pinned, { id: newId(), spec }] });
        return true;
      },
      unpin: (id) => saveState({ ...state, pinned: state.pinned.filter((p) => p.id !== id) }),

      lastAuditAt: state.lastAuditAt,
      lastAuditDay: state.lastAuditDay,
      markAuditRun: (at) => saveState({ ...state, lastAuditAt: at.toISOString(), lastAuditDay: format(at, "yyyy-MM-dd") }),

      singleKeyShortcuts,
      setSingleKeyShortcuts: (on) => {
        setSingleKeys(on);
        if (!isDemo) writePrefs({ ...readPrefs(), singleKeyShortcuts: on ? undefined : false });
      },
      shortcutsOpen,
      setShortcutsOpen,
    }),
    [ready, hasKey, isDemo, state, transport, panelOpen, items, pending, progress, send, log, addLog, saveLog, saveState, announce, singleKeyShortcuts, shortcutsOpen],
  );

  return <AiContext.Provider value={value}>{children}</AiContext.Provider>;
}

export function useAi(): AiContextValue {
  const ctx = useContext(AiContext);
  if (!ctx) throw new Error("useAi must be used inside <AiProvider>");
  return ctx;
}

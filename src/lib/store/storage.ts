/**
 * The only module in the app that touches Web Storage. Components and the
 * repository go through these adapters, so Phase 1 can replace the document
 * store with Supabase without touching UI code.
 */

export const STORAGE_KEYS = {
  document: "c3.document.v1",
  /** localStorage: one-time data migrations already saved into the document. Not part of the backup. */
  migrations: "c3.migrations.v1",
  prefs: "c3.prefs.v1",
  /** sessionStorage: survives reloads in this tab only, so demo mode sticks while you click around. */
  demoSession: "c3.demo",
  /** sessionStorage: the Hiring Team demo document, kept for this tab only. */
  teamSession: "c3.team.v1",
  /** sessionStorage: which Hiring Team role the demo is viewed as. */
  teamViewer: "c3.team.viewer.v1",
  /** localStorage: the person's Anthropic API key. Its own key, so it never joins the backup or prefs. */
  aiKey: "c3.ai.key.v1",
  /** localStorage: AI model choice, pinned reports and the last audit run. */
  aiState: "c3.ai.state.v1",
  /** localStorage: the AI activity log. */
  aiLog: "c3.ai.log.v1",
} as const;

/** Raw text persistence for the versioned document. */
export interface DocumentStore {
  readonly kind: "local" | "memory";
  /** Returns the raw stored string, or null if nothing is stored yet. */
  readRaw(): string | null;
  writeRaw(value: string): void;
  /** Whether a one-time migration has already been saved into the stored document. */
  hasMigration(name: string): boolean;
  markMigration(name: string): void;
}

function safeLocalStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // Storage disabled (e.g. strict privacy mode)
  }
}

function safeSessionStorage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

function readMigrations(): string[] {
  try {
    const parsed = JSON.parse(safeLocalStorage()?.getItem(STORAGE_KEYS.migrations) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function createLocalDocumentStore(key: string = STORAGE_KEYS.document): DocumentStore {
  return {
    kind: "local",
    readRaw: () => safeLocalStorage()?.getItem(key) ?? null,
    writeRaw: (value) => {
      const ls = safeLocalStorage();
      if (!ls) throw new Error("Browser storage is unavailable, so changes can't be saved.");
      ls.setItem(key, value);
    },
    hasMigration: (name) => readMigrations().includes(name),
    markMigration: (name) => {
      const done = readMigrations();
      if (!done.includes(name)) safeLocalStorage()?.setItem(STORAGE_KEYS.migrations, JSON.stringify([...done, name]));
    },
  };
}

/** In-memory store used by demo mode. Never writes to Web Storage. */
export function createMemoryDocumentStore(initial: string | null = null): DocumentStore {
  let value = initial;
  const migrations = new Set<string>();
  return {
    kind: "memory",
    readRaw: () => value,
    writeRaw: (next) => {
      value = next;
    },
    hasMigration: (name) => migrations.has(name),
    markMigration: (name) => {
      migrations.add(name);
    },
  };
}

// ---------------------------------------------------------------------------
// Preferences (kept outside the document so export/import round-trips exactly)
// ---------------------------------------------------------------------------

export type ThemePreference = "system" | "light" | "dark";

export interface Prefs {
  theme: ThemePreference;
  /** ISO timestamp of the last JSON export, for the backup reminder. */
  lastExportAt?: string;
  /** Desktop navigation rail shows icons only. */
  railCollapsed?: boolean;
  /** False turns off single-key shortcuts (N, /, ?, Shift H), per WCAG 2.1.4. */
  singleKeyShortcuts?: boolean;
}

const DEFAULT_PREFS: Prefs = { theme: "system" };

export function readPrefs(): Prefs {
  const raw = safeLocalStorage()?.getItem(STORAGE_KEYS.prefs);
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return {
      theme:
        parsed.theme === "light" || parsed.theme === "dark" || parsed.theme === "system"
          ? parsed.theme
          : "system",
      lastExportAt: typeof parsed.lastExportAt === "string" ? parsed.lastExportAt : undefined,
      railCollapsed: parsed.railCollapsed === true ? true : undefined,
      singleKeyShortcuts: parsed.singleKeyShortcuts === false ? false : undefined,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writePrefs(prefs: Prefs): void {
  safeLocalStorage()?.setItem(STORAGE_KEYS.prefs, JSON.stringify(prefs));
}

// ---------------------------------------------------------------------------
// Demo session flag
// ---------------------------------------------------------------------------

export function readDemoSession(): boolean {
  return safeSessionStorage()?.getItem(STORAGE_KEYS.demoSession) === "1";
}

export function writeDemoSession(on: boolean): void {
  const ss = safeSessionStorage();
  if (!ss) return;
  if (on) ss.setItem(STORAGE_KEYS.demoSession, "1");
  else ss.removeItem(STORAGE_KEYS.demoSession);
}

// ---------------------------------------------------------------------------
// Hiring Team demo (fictional data, this tab only)
// ---------------------------------------------------------------------------

export function readTeamSession(): string | null {
  return safeSessionStorage()?.getItem(STORAGE_KEYS.teamSession) ?? null;
}

export function writeTeamSession(raw: string | null): void {
  const ss = safeSessionStorage();
  if (!ss) return;
  if (raw === null) ss.removeItem(STORAGE_KEYS.teamSession);
  else ss.setItem(STORAGE_KEYS.teamSession, raw);
}

export function readTeamViewer(): string | null {
  return safeSessionStorage()?.getItem(STORAGE_KEYS.teamViewer) ?? null;
}

export function writeTeamViewer(raw: string): void {
  safeSessionStorage()?.setItem(STORAGE_KEYS.teamViewer, raw);
}

// ---------------------------------------------------------------------------
// Ask C3 (AI). Kept apart from the document, so the JSON backup never holds
// the API key, the activity log or AI preferences.
// ---------------------------------------------------------------------------

/** Raw text persistence for the AI layer: the key, AI state and the activity log. */
export interface AiStore {
  readonly kind: "local" | "memory";
  readKey(): string | null;
  writeKey(value: string | null): void;
  readState(): string | null;
  writeState(value: string): void;
  readLog(): string | null;
  writeLog(value: string | null): void;
}

export function createLocalAiStore(): AiStore {
  const get = (k: string) => safeLocalStorage()?.getItem(k) ?? null;
  const set = (k: string, v: string | null) => {
    const ls = safeLocalStorage();
    if (!ls) return;
    if (v === null) ls.removeItem(k);
    else ls.setItem(k, v);
  };
  return {
    kind: "local",
    readKey: () => get(STORAGE_KEYS.aiKey),
    writeKey: (v) => set(STORAGE_KEYS.aiKey, v),
    readState: () => get(STORAGE_KEYS.aiState),
    writeState: (v) => set(STORAGE_KEYS.aiState, v),
    readLog: () => get(STORAGE_KEYS.aiLog),
    writeLog: (v) => set(STORAGE_KEYS.aiLog, v),
  };
}

/** Demo mode: nothing is written to Web Storage, and no key is ever held. */
export function createMemoryAiStore(): AiStore {
  let state: string | null = null;
  let log: string | null = null;
  return {
    kind: "memory",
    readKey: () => null,
    writeKey: () => {},
    readState: () => state,
    writeState: (v) => {
      state = v;
    },
    readLog: () => log,
    writeLog: (v) => {
      log = v;
    },
  };
}

/** Subscribe to changes made to the document in another tab. */
export function onExternalDocumentChange(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.document) callback();
  };
  window.addEventListener("storage", handler);
  return () => window.removeEventListener("storage", handler);
}

/**
 * Inline script run before hydration so the saved theme (and a collapsed
 * navigation rail) applies without a
 * flash. Lives here so the "only storage.ts touches storage" rule holds.
 */
export const themeBootScript = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  STORAGE_KEYS.prefs,
)})||"{}");var t=p.theme;var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);document.documentElement.style.colorScheme=d?"dark":"light";if(p.railCollapsed===true)document.documentElement.dataset.rail="collapsed";}catch(e){}})();`;

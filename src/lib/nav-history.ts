/**
 * Remembers the in-app page the person was on before the current one, so a
 * Back link can return there instead of to a fixed page. Kept per tab in
 * sessionStorage: a fresh tab or a bookmark has no previous page.
 *
 * Paths are app paths (no basePath), with the query and hash, like
 * "/pay/#pay-<id>" or "/opportunity/?id=<id>".
 */

const KEY = "c3.nav.v1";
const EVENT = "c3:nav";

export interface NavHistory {
  current: string | null;
  previous: string | null;
}

export const PAGE_LABELS: Record<string, string> = {
  "/": "Today",
  "/pipeline/": "Pipeline",
  "/interviews/": "Interviews",
  "/pay/": "Pay",
  "/resumes/": "Resumes",
  "/settings/": "Settings",
  "/team/": "Hiring Dashboard",
  "/team/requisitions/": "Requisitions",
  "/team/onboarding/": "Onboarding",
  "/team/state-rules/": "State Rules",
};

const EMPTY: NavHistory = { current: null, previous: null };
let cache: { raw: string | null; value: NavHistory } = { raw: null, value: EMPTY };

export function readNavHistory(): NavHistory {
  if (typeof window === "undefined") return EMPTY;
  let raw: string | null = null;
  try {
    raw = window.sessionStorage.getItem(KEY);
  } catch {
    return EMPTY;
  }
  if (raw === cache.raw) return cache.value;
  let value = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === "object") {
      value = {
        current: typeof parsed.current === "string" ? parsed.current : null,
        previous: typeof parsed.previous === "string" ? parsed.previous : null,
      };
    }
  } catch {
    value = EMPTY;
  }
  cache = { raw, value };
  return value;
}

/** The history after arriving at `path`. Reloading the same page changes nothing. */
export function nextNavHistory(history: NavHistory, path: string): NavHistory {
  if (history.current === path) return history;
  return { current: path, previous: history.current };
}

export function recordPage(path: string): void {
  const before = readNavHistory();
  const after = nextNavHistory(before, path);
  if (after === before) return;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(after));
  } catch {
    return; // Storage unavailable: Back falls back to its default.
  }
  window.dispatchEvent(new Event(EVENT));
}

export function subscribeNavHistory(onChange: () => void): () => void {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

/**
 * The page to go back to from `here`. Before the tracker records `here`, the
 * stored current page is the one just left; after, it's the stored previous.
 */
export function backTarget(history: NavHistory, here: string): string | null {
  const samePage = (a: string | null) => !!a && pageKey(a) === pageKey(here);
  const candidate = samePage(history.current) ? history.previous : history.current;
  return candidate && !samePage(candidate) ? candidate : null;
}

const stripHash = (path: string) => path.split("#")[0];

/** Detail pages, where the ?id= is part of which page it is. */
const ID_PAGES = ["/opportunity/", "/team/requisition/"];

/**
 * What makes two paths the same page: the route, plus the id on a detail
 * page. Other query values (like demo=1) and the hash don't count.
 */
function pageKey(path: string): string {
  const [pathname, rest = ""] = stripHash(path).split("?");
  const id = ID_PAGES.includes(pathname) ? new URLSearchParams(rest).get("id") : null;
  return id ? `${pathname}?id=${id}` : pathname;
}

/** "/opportunity/?id=x" gives "x", anything else null. */
export function opportunityIdFrom(path: string): string | null {
  const [pathname, rest = ""] = stripHash(path).split("?");
  if (pathname !== "/opportunity/") return null;
  return new URLSearchParams(rest).get("id");
}

export function pageLabel(path: string): string | null {
  return PAGE_LABELS[stripHash(path).split("?")[0]] ?? null;
}

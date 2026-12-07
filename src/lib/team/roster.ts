import { PIPELINE_STAGES, type CandidateStage, type RehireStatus, type TeamDoc, type Worker, type WorkerType } from "@/lib/team/schema";

/**
 * One table of everyone: candidates, employees and contractors. Workers come
 * from the workers list; a new hire made in the demo without a worker record
 * yet still shows, from their onboarding record. A hired candidate shows once,
 * as the worker.
 *
 * A candidate who used to work here shows their rehire status, matched by
 * name. A real product would match on a person id, not a name.
 */

export type RosterKind = "candidate" | WorkerType;
export const ROSTER_KINDS = ["candidate", "employee", "contractor"] as const satisfies readonly RosterKind[];
export const ROSTER_KIND_LABELS: Record<RosterKind, string> = { candidate: "Candidate", employee: "Employee", contractor: "Contractor" };

export type RosterStatus = { kind: "stage"; stage: CandidateStage } | { kind: "active" } | { kind: "starting" } | { kind: "leaving" } | { kind: "former" };

export const REHIRE_LABELS: Record<RehireStatus, string> = {
  eligible: "Eligible for Rehire",
  "check-with-hr": "Check with HR",
  "not-eligible": "Not Eligible",
};

export interface RosterRow {
  id: string;
  name: string;
  kind: RosterKind;
  status: RosterStatus;
  title: string;
  department: string;
  salary?: number;
  payRate?: number;
  billRate?: number;
  hireDate?: string;
  terminationDate?: string;
  /** Contract end date, for contractors still working here. */
  contractEnd?: string;
  rehire?: RehireStatus;
  /** For a candidate who used to work here: their last day. */
  formerUntil?: string;
  /** Where to open the record. */
  href?: string;
  /** In the pipeline, or working here (including starting soon). */
  current: boolean;
}

const norm = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

function workerStatus(w: Pick<Worker, "hireDate" | "terminationDate">, today: string): RosterStatus {
  if (w.terminationDate && w.terminationDate <= today) return { kind: "former" };
  if (w.hireDate > today) return { kind: "starting" };
  return w.terminationDate ? { kind: "leaving" } : { kind: "active" };
}

/**
 * Rows for everyone in `doc` (the viewer's scoped document). `lookup` is the
 * full document, used only to find a returning candidate's rehire status.
 */
export function rosterRows(doc: TeamDoc, lookup: TeamDoc, today: string): RosterRow[] {
  const reqs = new Map(doc.requisitions.map((r) => [r.id, r]));
  // The most recent stint decides, for someone who has left more than once.
  const former = new Map<string, Worker>();
  for (const w of lookup.workers) {
    if (!w.terminationDate || w.terminationDate > today) continue;
    const prev = former.get(norm(w.name));
    if (!prev || prev.terminationDate! < w.terminationDate) former.set(norm(w.name), w);
  }

  const rows: RosterRow[] = [];
  for (const c of doc.candidates) {
    if (c.stage === "hired") continue;
    const r = reqs.get(c.requisitionId);
    const past = former.get(norm(c.name));
    rows.push({
      id: c.id,
      name: c.name,
      kind: "candidate",
      status: { kind: "stage", stage: c.stage },
      title: r?.title ?? "Unknown requisition",
      department: r?.department ?? "",
      salary: c.salary,
      payRate: c.payRate,
      billRate: c.billRate,
      rehire: past?.rehire,
      formerUntil: past?.terminationDate,
      href: r ? `/team/requisition/?id=${r.id}` : undefined,
      current: (PIPELINE_STAGES as readonly string[]).includes(c.stage),
    });
  }

  const withWorker = new Set(doc.workers.map((w) => w.hireId).filter(Boolean));
  for (const w of doc.workers) {
    const status = workerStatus(w, today);
    const left = status.kind === "former";
    rows.push({
      id: w.id,
      name: w.name,
      kind: w.workerType,
      status,
      title: w.title,
      department: w.department,
      salary: w.salary,
      payRate: w.payRate,
      billRate: w.billRate,
      hireDate: w.hireDate,
      terminationDate: w.terminationDate,
      contractEnd: !left && !w.terminationDate ? w.endDate : undefined,
      rehire: w.rehire,
      href: w.hireId && doc.hires.some((h) => h.id === w.hireId) ? `/team/onboarding/#hire-${w.hireId}` : undefined,
      current: !left,
    });
  }

  // Hires made in the demo, before anyone has added their worker record.
  for (const h of doc.hires) {
    if (withWorker.has(h.id)) continue;
    rows.push({
      id: `hire-row-${h.id}`,
      name: h.name,
      kind: h.workerType,
      status: workerStatus({ hireDate: h.startDate }, today),
      title: h.role,
      department: h.department,
      hireDate: h.startDate,
      contractEnd: h.endDate,
      href: `/team/onboarding/#hire-${h.id}`,
      current: true,
    });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Filtering and sorting
// ---------------------------------------------------------------------------

export type KindFilter = "all" | RosterKind;
export type ShowFilter = "current" | "former" | "everyone";
export const SHOW_LABELS: Record<ShowFilter, string> = { current: "Current", former: "Former and Closed", everyone: "Everyone" };

export function filterRoster(rows: RosterRow[], f: { kind: KindFilter; show: ShowFilter; query: string }): RosterRow[] {
  const q = norm(f.query);
  return rows.filter(
    (r) =>
      (f.kind === "all" || r.kind === f.kind) &&
      (f.show === "everyone" || (f.show === "current") === r.current) &&
      (!q || norm(`${r.name} ${r.title} ${r.department}`).includes(q)),
  );
}

export const SORT_KEYS = ["name", "kind", "title", "department", "payRate", "billRate", "salary", "hireDate", "terminationDate", "rehire"] as const;
export type SortKey = (typeof SORT_KEYS)[number];
export type SortDir = "asc" | "desc";

const REHIRE_ORDER: Record<RehireStatus, number> = { eligible: 0, "check-with-hr": 1, "not-eligible": 2 };

function sortValue(r: RosterRow, key: SortKey): string | number | undefined {
  switch (key) {
    case "kind":
      return ROSTER_KIND_LABELS[r.kind];
    case "rehire":
      return r.rehire ? REHIRE_ORDER[r.rehire] : undefined;
    default:
      return r[key];
  }
}

/** Sorted by one column. Empty values go last either way, and ties fall back to name. */
export function sortRoster(rows: RosterRow[], key: SortKey, dir: SortDir): RosterRow[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x === undefined || x === "") return y === undefined || y === "" ? a.name.localeCompare(b.name) : 1;
    if (y === undefined || y === "") return -1;
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return c ? c * sign : a.name.localeCompare(b.name);
  });
}

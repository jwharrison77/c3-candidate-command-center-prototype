"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  CircleCheck,
  CircleDot,
  CircleHelp,
  CircleSlash,
  CircleX,
  LogOut,
  Send,
  UserRoundCheck,
  UserRoundMinus,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pill } from "@/components/c3/badges";
import { Field, NativeSelect, TextInput } from "@/components/c3/field";
import { formatLongDay } from "@/components/team/parts";
import { useC3 } from "@/lib/store/context";
import { STAGE_LABELS } from "@/lib/team/pipeline";
import { canSeePay, canSeeRehire, type Role } from "@/lib/team/roles";
import {
  filterRoster,
  REHIRE_LABELS,
  ROSTER_KIND_LABELS,
  ROSTER_KINDS,
  rosterRows,
  SHOW_LABELS,
  sortRoster,
  type KindFilter,
  type RosterRow,
  type RosterStatus,
  type ShowFilter,
  type SortDir,
  type SortKey,
} from "@/lib/team/roster";
import type { RehireStatus } from "@/lib/team/schema";
import { useTeam } from "@/lib/team/store";
import { cn } from "@/lib/utils";

const INTROS: Record<Role, string> = {
  "hr-admin": "Every candidate, employee and contractor, with pay, hire and termination dates, and rehire status.",
  recruiter: "Candidates on your requisitions. Anyone who used to work here shows their rehire status.",
  "hiring-manager": "Your direct reports, past and present, and candidates for your requisitions.",
  it: "",
};

const KIND_FILTER_LABELS: Record<KindFilter, string> = { all: "All", candidate: "Candidates", employee: "Employees", contractor: "Contractors" };

const salaryFmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const rateFmt = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 });

/** An empty cell: a quiet dot on screen, "None" to a screen reader. */
function Empty() {
  return (
    <>
      <span aria-hidden="true" className="text-muted-foreground">
        ·
      </span>
      <span className="sr-only">None</span>
    </>
  );
}

const money = (n: number | undefined, fmt: Intl.NumberFormat) => (n === undefined ? <Empty /> : fmt.format(n));

const STATUS: Record<Exclude<RosterStatus["kind"], "stage">, { tone: "win" | "me" | "notice" | "hold"; icon: LucideIcon; label: string }> = {
  active: { tone: "win", icon: UserRoundCheck, label: "Active" },
  starting: { tone: "me", icon: CalendarClock, label: "Starting Soon" },
  leaving: { tone: "notice", icon: LogOut, label: "Leaving" },
  former: { tone: "hold", icon: UserRoundMinus, label: "Former" },
};

function StatusPill({ status }: { status: RosterStatus }) {
  if (status.kind === "stage") {
    const s = status.stage;
    if (s === "offer")
      return (
        <Pill tone="them" icon={Send} className="whitespace-nowrap">
          Offer
        </Pill>
      );
    if (s === "not-selected" || s === "withdrew")
      return (
        <Pill tone="hold" icon={CircleSlash} className="whitespace-nowrap">
          {STAGE_LABELS[s]}
        </Pill>
      );
    return (
      <Pill tone="chip" icon={CircleDot} className="whitespace-nowrap">
        {STAGE_LABELS[s]}
      </Pill>
    );
  }
  const { tone, icon, label } = STATUS[status.kind];
  return (
    <Pill tone={tone} icon={icon} className="whitespace-nowrap">
      {label}
    </Pill>
  );
}

const REHIRE: Record<RehireStatus, { tone: "win" | "them" | "stale"; icon: LucideIcon }> = {
  eligible: { tone: "win", icon: CircleCheck },
  "check-with-hr": { tone: "them", icon: CircleHelp },
  "not-eligible": { tone: "stale", icon: CircleX },
};

function RehireCell({ row }: { row: RosterRow }) {
  if (!row.rehire) return <Empty />;
  const { tone, icon } = REHIRE[row.rehire];
  return (
    <div className="grid justify-items-start gap-1">
      <Pill tone={tone} icon={icon} className="whitespace-nowrap">
        {REHIRE_LABELS[row.rehire]}
      </Pill>
      {row.formerUntil ? <span className="text-sm whitespace-nowrap text-muted-foreground">Worked here until {formatLongDay(row.formerUntil)}</span> : null}
    </div>
  );
}

function SortHeader({
  label,
  k,
  sort,
  onSort,
  numeric,
  className,
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onSort: (k: SortKey) => void;
  numeric?: boolean;
  className?: string;
}) {
  const active = sort.key === k;
  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
      className={cn("px-1 py-1 font-medium", numeric && "text-right", className)}
    >
      <button
        type="button"
        onClick={() => onSort(k)}
        className={cn(
          "inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 whitespace-nowrap hover:bg-muted hover:text-foreground",
          active && "text-foreground",
          numeric && "flex-row-reverse",
        )}
      >
        {label}
        <Icon aria-hidden="true" className={cn("size-4 shrink-0", !active && "opacity-60")} />
      </button>
    </th>
  );
}

const cell = "px-3 py-2 align-middle";
/** The name column stays put while the rest of the table scrolls sideways. */
const pinned = "sticky left-0 z-[1] border-r bg-card";
const NUMERIC: SortKey[] = ["payRate", "billRate", "salary"];
/** Numbers start high, dates start most recent, and words start at A. */
const firstDir = (k: SortKey): SortDir => (NUMERIC.includes(k) || k === "hireDate" || k === "terminationDate" ? "desc" : "asc");
const DIR_WORDS: Record<SortKey, [string, string]> = {
  name: ["A to Z", "Z to A"],
  kind: ["A to Z", "Z to A"],
  title: ["A to Z", "Z to A"],
  department: ["A to Z", "Z to A"],
  payRate: ["lowest first", "highest first"],
  billRate: ["lowest first", "highest first"],
  salary: ["lowest first", "highest first"],
  hireDate: ["oldest first", "newest first"],
  terminationDate: ["oldest first", "newest first"],
  rehire: ["eligible first", "not eligible first"],
};

export function TeamPeopleView() {
  const { doc, fullDoc, today, viewer } = useTeam();
  const { announce } = useC3();
  const [kind, setKind] = useState<KindFilter>("all");
  const [show, setShow] = useState<ShowFilter>("current");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "name", dir: "asc" });

  const all = useMemo(() => (doc && fullDoc ? rosterRows(doc, fullDoc, today) : []), [doc, fullDoc, today]);
  if (!doc)
    return (
      <p className="text-sm text-muted-foreground" role="status">
        Loading the Hiring Team demo…
      </p>
    );

  const pay = canSeePay(viewer);
  const rehire = canSeeRehire(viewer);
  // Recruiters only see candidates, who have no hire or termination dates.
  const dates = all.some((r) => r.kind !== "candidate");
  const kinds = ROSTER_KINDS.filter((k) => all.some((r) => r.kind === k));
  const rows = sortRoster(filterRoster(all, { kind, show, query }), sort.key, sort.dir);

  const labels: Partial<Record<SortKey, string>> = {
    name: "Name",
    kind: "Type",
    title: "Title",
    department: "Department",
    ...(pay ? { payRate: "Rate", billRate: "Bill Rate", salary: "Salary" } : {}),
    ...(dates ? { hireDate: "Hire Date", terminationDate: "Termination Date" } : {}),
    ...(rehire ? { rehire: "Rehire Status" } : {}),
  };

  const onSort = (k: SortKey) => {
    const dir: SortDir = sort.key === k ? (sort.dir === "asc" ? "desc" : "asc") : firstDir(k);
    setSort({ key: k, dir });
    announce(`Sorted by ${labels[k]}, ${DIR_WORDS[k][dir === "asc" ? 0 : 1]}`);
  };

  const header = (k: SortKey) => (labels[k] ? <SortHeader key={k} label={labels[k]} k={k} sort={sort} onSort={onSort} numeric={NUMERIC.includes(k)} /> : null);
  const filtered = kind !== "all" || show !== "current" || !!query.trim();

  return (
    <div className="mx-auto grid w-full max-w-7xl grid-cols-[minmax(0,1fr)] gap-6">
      <div className="grid gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">People</h1>
        <p className="text-muted-foreground">{INTROS[viewer.role]}</p>
        <p className="text-sm text-muted-foreground">
          {pay
            ? "Pay is sensitive and visible to HR only. Share it only with people who need it."
            : rehire
              ? "Pay is visible to HR only."
              : "Pay is visible to HR only, and rehire status to HR and recruiters."}
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        {kinds.length > 1 ? (
          <div role="group" aria-label="Type" className="inline-flex w-fit flex-wrap rounded-lg bg-muted p-1">
            {(["all", ...kinds] as KindFilter[]).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={kind === k}
                onClick={() => setKind(k)}
                className={cn(
                  "min-h-11 rounded-md px-3 text-sm font-medium",
                  kind === k ? "bg-card text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {KIND_FILTER_LABELS[k]}
              </button>
            ))}
          </div>
        ) : null}
        <Field label="Show" className="w-full sm:w-56">
          {(p) => (
            <NativeSelect {...p} value={show} onChange={(e) => setShow(e.target.value as ShowFilter)}>
              {(Object.keys(SHOW_LABELS) as ShowFilter[]).map((s) => (
                <option key={s} value={s}>
                  {SHOW_LABELS[s]}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field label="Search" className="w-full sm:w-72">
          {(p) => <TextInput {...p} type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, title or department" />}
        </Field>
      </div>

      <p role="status" className="text-sm text-muted-foreground">
        Showing {rows.length} of {all.length} {all.length === 1 ? "person" : "people"}
      </p>

      {rows.length ? (
        <div role="region" aria-labelledby="people-caption" tabIndex={0} className="relative overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-left">
            <caption id="people-caption" className="sr-only">
              People{filtered ? ", filtered" : ""}. {pay ? "Rate and bill rate are per hour, salary is per year." : ""}
            </caption>
            <thead>
              <tr className="border-b text-sm text-muted-foreground">
                <SortHeader label="Name" k="name" sort={sort} onSort={onSort} className={pinned} />
                {header("kind")}
                <th scope="col" className="px-3 py-1 font-medium whitespace-nowrap">
                  Status
                </th>
                {(["title", "department", "payRate", "billRate", "salary", "hireDate", "terminationDate", "rehire"] as SortKey[]).map((k) => header(k))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b last:border-0">
                  <th scope="row" className={cn(cell, pinned, "font-medium whitespace-nowrap")}>
                    {r.href ? (
                      <Link
                        href={r.href}
                        className="inline-flex min-h-11 items-center underline decoration-muted-foreground/60 underline-offset-4 hover:decoration-current"
                      >
                        {r.name}
                      </Link>
                    ) : (
                      <span className="inline-flex min-h-11 items-center">{r.name}</span>
                    )}
                  </th>
                  <Td className="whitespace-nowrap">{ROSTER_KIND_LABELS[r.kind]}</Td>
                  <Td>
                    <StatusPill status={r.status} />
                  </Td>
                  <Td className="min-w-48">{r.title}</Td>
                  <Td className="min-w-40">{r.department || <Empty />}</Td>
                  {pay ? (
                    <>
                      <Td className="tabular text-right whitespace-nowrap">{money(r.payRate, rateFmt)}</Td>
                      <Td className="tabular text-right whitespace-nowrap">{money(r.billRate, rateFmt)}</Td>
                      <Td className="tabular text-right whitespace-nowrap">{money(r.salary, salaryFmt)}</Td>
                    </>
                  ) : null}
                  {dates ? <Td className="whitespace-nowrap">{r.hireDate ? formatLongDay(r.hireDate) : <Empty />}</Td> : null}
                  {dates ? (
                    <Td className="whitespace-nowrap">
                      {r.terminationDate ? (
                        formatLongDay(r.terminationDate)
                      ) : r.contractEnd ? (
                        <span className="text-sm text-muted-foreground">Contract ends {formatLongDay(r.contractEnd)}</span>
                      ) : (
                        <Empty />
                      )}
                    </Td>
                  ) : null}
                  {rehire ? (
                    <Td>
                      <RehireCell row={r} />
                    </Td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid justify-items-start gap-3 rounded-lg border border-dashed bg-card p-4">
          <div className="grid gap-1">
            <p className="font-medium">No one matches these filters</p>
            <p className="text-muted-foreground">
              {all.length
                ? "Try another search, or show everyone."
                : viewer.role === "recruiter"
                  ? "You have no candidates yet. They show here once someone applies to one of your requisitions."
                  : "No one is in this view yet."}
            </p>
          </div>
          {all.length ? (
            <Button
              variant="outline"
              size="lg"
              onClick={() => {
                setKind("all");
                setShow("everyone");
                setQuery("");
              }}
            >
              Show Everyone
            </Button>
          ) : null}
        </div>
      )}
      {pay && rows.length ? (
        <p className="text-sm text-muted-foreground">
          Rate and Bill Rate are per hour. Bill Rate is what a contractor&apos;s agency charges. Salary is per year.
        </p>
      ) : null}
    </div>
  );
}

function Td({ className, children }: { className?: string; children: ReactNode }) {
  return <td className={cn(cell, className)}>{children}</td>;
}

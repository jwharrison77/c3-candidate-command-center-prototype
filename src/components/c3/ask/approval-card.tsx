"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CircleCheck, ClipboardCheck, PencilLine, Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, NativeSelect, TextArea, TextInput } from "@/components/c3/field";
import { localInputToIsoWithOffset, toDateTimeInputValue } from "@/lib/derive";
import { applyOps, describeOp, editFields, parseOp, type EditField, type Op } from "@/lib/ai/tools/write";
import { useC3, useDoc } from "@/lib/store/context";
import type { C3Document } from "@/lib/schema";
import { cn } from "@/lib/utils";

/**
 * The one place a proposed change can be applied. It lists every change in
 * words (before and after), and nothing is written until Apply. All changes
 * apply together or not at all, through the repository. Apply is never
 * focused automatically, so a stray Enter can't apply anything.
 */

export type ApprovalOutcome = "applied" | "edited" | "cancelled";

const UNDO_MS = 10_000;

type Phase = { kind: "review" } | { kind: "edit" } | { kind: "applied"; before: C3Document; after: C3Document; undoOpen: boolean } | { kind: "undone" } | { kind: "cancelled" };

export function ApprovalCard({ ops: initial, heading = "Review these changes", onOutcome }: { ops: Op[]; heading?: string; onOutcome?: (o: ApprovalOutcome) => void }) {
  const doc = useDoc();
  const { repo, state, announce } = useC3();
  const [ops, setOps] = useState<Op[]>(initial);
  const [edited, setEdited] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "review" });
  const [error, setError] = useState<string>();
  const headingId = useId();
  const statusRef = useRef<HTMLParagraphElement>(null);

  // Undo stays available for 10 seconds after Apply.
  const undoOpen = phase.kind === "applied" && phase.undoOpen;
  useEffect(() => {
    if (!undoOpen) return;
    const t = window.setTimeout(() => setPhase((p) => (p.kind === "applied" ? { ...p, undoOpen: false } : p)), UNDO_MS);
    return () => window.clearTimeout(t);
  }, [undoOpen]);

  if (!doc) return null;

  const apply = () => {
    if (!repo) return;
    try {
      const { before, after } = applyOps(repo, ops);
      setError(undefined);
      setPhase({ kind: "applied", before, after, undoOpen: true });
      announce(ops.length === 1 ? "Change applied" : `${ops.length} changes applied`);
      onOutcome?.(edited ? "edited" : "applied");
      queueMicrotask(() => statusRef.current?.focus());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Those changes couldn't be applied. Nothing was changed.");
    }
  };

  const undo = () => {
    if (phase.kind !== "applied" || !repo) return;
    const current = state?.status === "ready" ? state.doc : null;
    if (current !== phase.after) {
      announce("Can't undo: your data changed since these changes were applied");
      return;
    }
    repo.replaceDocument(phase.before);
    setPhase({ kind: "undone" });
    announce("Changes undone");
  };

  const cancel = () => {
    setPhase({ kind: "cancelled" });
    announce("Cancelled. Nothing was changed");
    onOutcome?.("cancelled");
  };

  return (
    <section aria-labelledby={headingId} className="grid gap-3 rounded-lg border-2 border-insight/40 bg-card p-4" data-approval-card>
      <h3 id={headingId} className="flex items-center gap-2 font-semibold">
        <ClipboardCheck aria-hidden="true" className="size-4 shrink-0 text-insight" />
        {heading}
        <span className="text-sm font-normal text-muted-foreground">
          ({ops.length} {ops.length === 1 ? "change" : "changes"})
        </span>
      </h3>

      {phase.kind === "edit" ? (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            setPhase({ kind: "review" });
          }}
        >
          {ops.map((op, i) => (
            <OpEditor
              key={i}
              doc={doc}
              op={op}
              onChange={(next) => {
                setEdited(true);
                setOps(ops.map((o, j) => (j === i ? next : o)));
              }}
            />
          ))}
          <div>
            <Button type="submit" variant="outline">
              Done Editing
            </Button>
          </div>
        </form>
      ) : (
        <ChangeList doc={phase.kind === "applied" ? phase.before : doc} ops={ops} />
      )}

      {error ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}

      {phase.kind === "review" || phase.kind === "edit" ? (
        <>
          <p className="text-sm text-muted-foreground">Nothing changes until you choose Apply. All changes are applied together.</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={apply} disabled={phase.kind === "edit"}>
              <CircleCheck aria-hidden="true" />
              Apply{ops.length > 1 ? ` ${ops.length} Changes` : ""}
            </Button>
            {phase.kind === "review" && ops.some((op) => editFields(doc, op).length) ? (
              <Button variant="outline" onClick={() => setPhase({ kind: "edit" })}>
                <PencilLine aria-hidden="true" />
                Edit
              </Button>
            ) : null}
            <Button variant="ghost" onClick={cancel}>
              <X aria-hidden="true" />
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p ref={statusRef} tabIndex={-1} className="flex items-center gap-1.5 text-sm font-medium outline-none">
            {phase.kind === "applied" ? (
              <>
                <CircleCheck aria-hidden="true" className="size-4 text-up" />
                Applied{edited ? " with your edits" : ""}
              </>
            ) : phase.kind === "undone" ? (
              <>
                <Undo2 aria-hidden="true" className="size-4" />
                Undone. Nothing is changed.
              </>
            ) : (
              <>
                <X aria-hidden="true" className="size-4" />
                Cancelled. Nothing was changed.
              </>
            )}
          </p>
          {undoOpen ? (
            <Button size="sm" variant="outline" onClick={undo}>
              <Undo2 aria-hidden="true" />
              Undo
            </Button>
          ) : null}
        </div>
      )}
    </section>
  );
}

function ChangeList({ doc, ops }: { doc: C3Document; ops: Op[] }) {
  return (
    <ol className="grid gap-3">
      {ops.map((op, i) => {
        const d = describeOp(doc, op);
        return (
          <li key={i} className="grid gap-1.5">
            <p>
              <span className="font-medium">{d.title}</span>
              {d.target ? <span className="text-muted-foreground">: {d.target}</span> : null}
            </p>
            {/* A real table, so each value is read with its Before or After heading. */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-muted-foreground">
                    <th scope="col" className="py-1 pr-3 font-medium">
                      Field
                    </th>
                    <th scope="col" className="py-1 pr-3 font-medium">
                      Before
                    </th>
                    <th scope="col" className="py-1 font-medium">
                      After
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {d.changes.map((c) => (
                    <tr key={c.field} className="border-t align-top">
                      <th scope="row" className="py-1.5 pr-3 font-medium">
                        {c.field}
                      </th>
                      <td className="py-1.5 pr-3 text-muted-foreground">{c.before}</td>
                      <td className="py-1.5 font-medium whitespace-pre-line">{c.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function OpEditor({ doc, op, onChange }: { doc: C3Document; op: Op; onChange: (op: Op) => void }) {
  const d = describeOp(doc, op);
  const fields = editFields(doc, op);
  const values = op as unknown as Record<string, unknown>;
  const set = (key: string, value: unknown) => onChange({ ...op, [key]: value } as Op);
  const { kind, ...input } = op;
  const check = parseOp(doc, kind, input);
  return (
    <fieldset className="grid min-w-0 gap-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-semibold">
        {d.title}
        {d.target ? `: ${d.target}` : ""}
      </legend>
      {fields.map((f) => (
        <EditInput key={f.key} field={f} value={values[f.key]} onChange={(v) => set(f.key, v)} />
      ))}
      {!check.ok ? <p className="text-sm font-medium text-destructive">{check.error}</p> : null}
    </fieldset>
  );
}

function EditInput({ field: f, value, onChange }: { field: EditField; value: unknown; onChange: (v: unknown) => void }) {
  if (f.type === "checkbox") {
    return (
      <label className="inline-flex min-h-11 items-center gap-2 font-medium">
        <input type="checkbox" className="size-5" checked={value === true} onChange={(e) => onChange(e.target.checked)} />
        {f.label}
      </label>
    );
  }
  return (
    <Field label={f.label} hint={f.optional ? "Optional" : undefined}>
      {(p) =>
        f.type === "select" ? (
          <NativeSelect {...p} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || undefined)}>
            {f.optional || value === undefined ? <option value="">None</option> : null}
            {f.options?.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </NativeSelect>
        ) : f.type === "textarea" ? (
          <TextArea {...p} rows={4} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />
        ) : f.type === "datetime" ? (
          <TextInput
            {...p}
            type="datetime-local"
            value={typeof value === "string" && value ? toDateTimeInputValue(new Date(value)) : ""}
            onChange={(e) => onChange(e.target.value ? localInputToIsoWithOffset(e.target.value) : undefined)}
          />
        ) : f.type === "number" ? (
          <TextInput {...p} type="number" inputMode="numeric" min={1} value={String(value ?? "")} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : undefined)} />
        ) : (
          <TextInput {...p} type={f.type === "date" ? "date" : "text"} className={cn(f.type === "date" && "w-fit")} value={String(value ?? "")} onChange={(e) => onChange(e.target.value || undefined)} />
        )
      }
    </Field>
  );
}

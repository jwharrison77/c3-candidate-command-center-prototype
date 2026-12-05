"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Download, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Field, TextInput } from "@/components/c3/field";
import { ImportPanel } from "@/components/c3/import-panel";
import { backupFilename, downloadText } from "@/lib/backup";
import { formatDate } from "@/lib/derive";
import { DEFAULT_STAGES, STAGE_GROUPS, type Stage, type StageGroup } from "@/lib/schema";
import { newId } from "@/lib/store/repository";
import { useActions, useC3, useDoc } from "@/lib/store/context";
import type { ThemePreference } from "@/lib/store/storage";

const GROUP_LABELS: Record<StageGroup, string> = {
  prospecting: "Prospecting",
  active: "Active",
  placed: "Placed",
  closed: "Closed",
};
const DEFAULT_IDS = new Set(DEFAULT_STAGES.map((s) => s.id));

function Card({ id, title, description, children }: { id: string; title: string; description?: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-xl border bg-card p-4 scroll-mt-24">
      <div className="grid gap-1">
        <h2 id={`${id}-h`} className="text-lg font-semibold">
          {title}
        </h2>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function SwitchRow({ id, label, description, checked, onChange }: { id: string; label: string; description: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="grid gap-0.5">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <p id={`${id}-desc`} className="text-sm text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} aria-describedby={`${id}-desc`} />
    </div>
  );
}

export function SettingsView() {
  const doc = useDoc();
  const ctx = useC3();
  const { guard, announce } = useActions();
  if (!doc) return null;
  const settings = doc.workspace.settings;

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>

      <Card id="general" title="General">
        <SwitchRow
          id="demo-mode"
          label="Demo mode"
          description="Load fictional sample data. Nothing you do in demo mode is saved, and your real data isn't touched."
          checked={ctx.isDemo}
          onChange={(on) => (on ? ctx.enterDemo() : ctx.exitDemo())}
        />
        <SwitchRow
          id="settings-hide-comp"
          label="Hide comp"
          description="Replace every compensation value with “Hidden”. Shortcut: Shift+H."
          checked={settings.hideComp}
          onChange={(on) => guard((r) => r.updateSettings({ hideComp: on }), () => (on ? "Compensation hidden" : "Compensation shown"))}
        />
        <fieldset className="grid min-w-0 gap-2">
          <legend className="text-sm font-medium">Theme</legend>
          <div className="flex flex-wrap gap-4">
            {(["system", "light", "dark"] as ThemePreference[]).map((t) => (
              <label key={t} className="inline-flex min-h-6 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="theme"
                  value={t}
                  checked={ctx.theme === t}
                  onChange={() => ctx.setTheme(t)}
                  className="size-4 accent-current"
                />
                {t === "system" ? "Match my device" : t === "light" ? "Light" : "Dark"}
              </label>
            ))}
          </div>
        </fieldset>
        <StaleForm key={settings.staleAfterDays} value={settings.staleAfterDays} onSave={(n) => guard((r) => r.updateSettings({ staleAfterDays: n }), () => `Going quiet threshold set to ${n} days`)} />
      </Card>

      <Card id="stages" title="Pipeline stages" description="Groups are fixed. Rename, reorder, hide or add stages within each group. Stages that still hold opportunities can't be hidden or removed.">
        <StageEditor />
      </Card>

      <Card id="rounds" title="Default interview rounds" description="New opportunities start with these rounds. You can still edit rounds on each opportunity.">
        <RoundsTemplate key={settings.defaultRounds.join("|")} rounds={settings.defaultRounds} onSave={(r) => guard((x) => x.updateSettings({ defaultRounds: r }), () => "Default rounds saved")} />
      </Card>

      <Card id="backup" title="Backup" description="Your data lives only in this browser. Export a backup regularly and keep it somewhere safe.">
        <div className="grid gap-2">
          <div>
            <Button
              size="lg"
              onClick={() => {
                const json = ctx.repo?.exportJson();
                if (!json) return;
                downloadText(backupFilename(), json);
                ctx.markExported();
                announce("Backup exported");
              }}
            >
              <Download aria-hidden="true" />
              Export JSON
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {ctx.isDemo
              ? "In demo mode this exports the demo data."
              : ctx.lastExportAt
                ? `Last export: ${formatDate(new Date(ctx.lastExportAt))}.`
                : "You haven't exported yet."}
          </p>
        </div>
        <div className="grid min-w-0 gap-2 border-t pt-4">
          <h3 className="text-sm font-semibold">Import JSON</h3>
          <p className="text-sm text-muted-foreground">Restores a backup. You&apos;ll see what&apos;s in the file and confirm before anything is replaced.</p>
          <ImportPanel />
        </div>
      </Card>
    </div>
  );
}

function StaleForm({ value, onSave }: { value: number; onSave: (n: number) => void }) {
  const [v, setV] = useState(String(value));
  const [error, setError] = useState<string>();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 365) {
      setError("Enter a whole number of days between 1 and 365.");
      return;
    }
    setError(undefined);
    onSave(n);
  };
  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-2">
      <Field label="Going quiet after (days)" hint="Opportunities waiting on them with no activity this long show as going quiet." error={error} className="w-full max-w-xs">
        {(p) => <TextInput {...p} type="number" min={1} max={365} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} />}
      </Field>
      <Button type="submit" variant="outline" size="lg">
        Save
      </Button>
    </form>
  );
}

function StageEditor() {
  const doc = useDoc();
  const { guard } = useActions();
  const [newNames, setNewNames] = useState<Partial<Record<StageGroup, string>>>({});
  if (!doc) return null;
  const stages = doc.workspace.stageConfig.stages;
  const usage = (id: string) => doc.opportunities.filter((o) => o.stageId === id).length;
  const save = (next: Stage[], msg: string) => guard((r) => r.updateStages(next), () => msg);

  const moveWithinGroup = (stage: Stage, dir: -1 | 1) => {
    const group = stages.filter((s) => s.group === stage.group);
    const i = group.findIndex((s) => s.id === stage.id);
    const j = i + dir;
    if (j < 0 || j >= group.length) return;
    const reordered = [...group];
    [reordered[i], reordered[j]] = [reordered[j], reordered[i]];
    // Rebuild in fixed group order so groups never interleave.
    const next = STAGE_GROUPS.flatMap((g) => (g === stage.group ? reordered : stages.filter((s) => s.group === g)));
    save(next, `Moved ${stage.name} to position ${j + 1} in ${GROUP_LABELS[stage.group]}`);
  };

  return (
    <div className="grid gap-5">
      {STAGE_GROUPS.map((g) => {
        const group = stages.filter((s) => s.group === g);
        return (
          <fieldset key={g} className="grid min-w-0 gap-2">
            <legend className="mb-1 text-sm font-semibold">{GROUP_LABELS[g]}</legend>
            <ol className="grid gap-2">
              {group.map((stage, i) => {
                const used = usage(stage.id);
                return (
                  <li key={stage.id} className="grid gap-2 rounded-lg border p-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                    <StageName stage={stage} onCommit={(name) => save(stages.map((s) => (s.id === stage.id ? { ...s, name } : s)), `Renamed stage to ${name}`)} />
                    <label className="inline-flex min-h-9 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4"
                        checked={stage.hidden}
                        disabled={used > 0 && !stage.hidden}
                        onChange={(e) =>
                          save(
                            stages.map((s) => (s.id === stage.id ? { ...s, hidden: e.target.checked } : s)),
                            `${stage.name} ${e.target.checked ? "hidden" : "shown"}`,
                          )
                        }
                        aria-describedby={used ? `used-${stage.id}` : undefined}
                      />
                      Hidden
                    </label>
                    <div className="flex gap-1">
                      <Button type="button" variant="outline" size="icon" disabled={i === 0} onClick={() => moveWithinGroup(stage, -1)} aria-label={`Move ${stage.name} up`}>
                        <ArrowUp aria-hidden="true" />
                      </Button>
                      <Button type="button" variant="outline" size="icon" disabled={i === group.length - 1} onClick={() => moveWithinGroup(stage, 1)} aria-label={`Move ${stage.name} down`}>
                        <ArrowDown aria-hidden="true" />
                      </Button>
                      {!DEFAULT_IDS.has(stage.id) ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={used > 0}
                          onClick={() => save(stages.filter((s) => s.id !== stage.id), `Removed ${stage.name}`)}
                          aria-label={`Remove ${stage.name}`}
                        >
                          <X aria-hidden="true" />
                        </Button>
                      ) : null}
                    </div>
                    {used ? (
                      <p id={`used-${stage.id}`} className="text-xs text-muted-foreground sm:col-span-3">
                        {used} {used === 1 ? "opportunity is" : "opportunities are"} in this stage.
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const name = newNames[g]?.trim();
                if (!name) return;
                const last = stages.map((s) => s.group).lastIndexOf(g);
                const next = [...stages];
                next.splice(last + 1, 0, { id: newId(), name, group: g, hidden: false });
                save(next, `Added ${name} to ${GROUP_LABELS[g]}`);
                setNewNames((n) => ({ ...n, [g]: "" }));
              }}
            >
              <Field label={`New ${GROUP_LABELS[g]} stage`} className="min-w-40 flex-1">
                {(p) => <TextInput {...p} value={newNames[g] ?? ""} onChange={(e) => setNewNames((n) => ({ ...n, [g]: e.target.value }))} />}
              </Field>
              <Button type="submit" variant="outline" size="lg">
                <Plus aria-hidden="true" />
                Add stage
              </Button>
            </form>
          </fieldset>
        );
      })}
    </div>
  );
}

function StageName({ stage, onCommit }: { stage: Stage; onCommit: (name: string) => void }) {
  const [name, setName] = useState(stage.name);
  const commit = () => {
    const t = name.trim();
    if (!t) setName(stage.name);
    else if (t !== stage.name) onCommit(t);
  };
  return (
    <Field label="Stage name">
      {(p) => (
        <TextInput
          {...p}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
        />
      )}
    </Field>
  );
}

function RoundsTemplate({ rounds, onSave }: { rounds: string[]; onSave: (r: string[]) => void }) {
  const [list, setList] = useState(rounds);
  const [newName, setNewName] = useState("");
  const dirty = list.join("|") !== rounds.join("|");
  const swap = (i: number, j: number) => {
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    setList(next);
  };
  return (
    <div className="grid gap-3">
      <ol className="grid gap-2">
        {list.map((name, i) => (
          <li key={`${i}-${list.length}`} className="flex flex-wrap items-end gap-2">
            <Field label={`Round ${i + 1}`} className="min-w-40 flex-1">
              {(p) => <TextInput {...p} value={name} onChange={(e) => setList(list.map((n, k) => (k === i ? e.target.value : n)))} />}
            </Field>
            <Button type="button" variant="outline" size="icon-lg" disabled={i === 0} onClick={() => swap(i, i - 1)} aria-label={`Move round ${i + 1} up`}>
              <ArrowUp aria-hidden="true" />
            </Button>
            <Button type="button" variant="outline" size="icon-lg" disabled={i === list.length - 1} onClick={() => swap(i, i + 1)} aria-label={`Move round ${i + 1} down`}>
              <ArrowDown aria-hidden="true" />
            </Button>
            <Button type="button" variant="outline" size="icon-lg" onClick={() => setList(list.filter((_, k) => k !== i))} aria-label={`Remove round ${i + 1}`}>
              <X aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Add a round" className="min-w-40 flex-1">
          {(p) => (
            <TextInput
              {...p}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newName.trim()) {
                  e.preventDefault();
                  setList([...list, newName.trim()]);
                  setNewName("");
                }
              }}
            />
          )}
        </Field>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            if (!newName.trim()) return;
            setList([...list, newName.trim()]);
            setNewName("");
          }}
        >
          <Plus aria-hidden="true" />
          Add
        </Button>
      </div>
      <div className="flex justify-end">
        <Button
          size="lg"
          disabled={!dirty}
          onClick={() => onSave(list.map((n) => n.trim()).filter(Boolean))}
        >
          Save default rounds
        </Button>
      </div>
    </div>
  );
}

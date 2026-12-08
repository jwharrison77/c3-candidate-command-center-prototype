"use client";

import { OfferTargets } from "@/components/c3/offers/targets";
import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Download, Plus, Users } from "lucide-react";
import { SortableList, arrayMove } from "@/components/c3/sortable-list";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Field, TextInput } from "@/components/c3/field";
import { LinkFields, ProfileLinkList, submitLinks } from "@/components/c3/profile-links";
import { linkList, type LinkKind, type ProfileLinks } from "@/lib/links";
import { ImportPanel } from "@/components/c3/import-panel";
import { AiPromptPanel } from "@/components/c3/ai-prompt-panel";
import { AiActivityLog, AiKeySettings } from "@/components/c3/ai-settings";
import { useAi } from "@/lib/ai/context";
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
    <section id={id} aria-labelledby={`${id}-h`} className="grid grid-cols-[minmax(0,1fr)] gap-4 rounded-lg border bg-card p-4 scroll-mt-24">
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
  const ai = useAi();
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
          label="Hide Comp"
          description="Replace every compensation value with “Hidden”. Shortcut: Shift+H."
          checked={settings.hideComp}
          onChange={(on) => guard((r) => r.updateSettings({ hideComp: on }), () => (on ? "Compensation hidden" : "Compensation shown"))}
        />
        <fieldset className="grid min-w-0 gap-2">
          <legend className="text-sm font-medium">Theme</legend>
          <div className="flex flex-wrap gap-4">
            {(["system", "light", "dark"] as ThemePreference[]).map((t) => (
              <label key={t} className="inline-flex min-h-11 items-center gap-2">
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
        <SwitchRow
          id="single-key-shortcuts"
          label="Single-Key Shortcuts"
          description="N for quick add, / for Ask C3, ? for the shortcut list and Shift+H to hide comp. Turn these off if you use speech input or keep pressing them by accident. Ctrl+K or ⌘K still opens search."
          checked={ai.singleKeyShortcuts}
          onChange={(on) => {
            ai.setSingleKeyShortcuts(on);
            announce(on ? "Single-key shortcuts on" : "Single-key shortcuts off");
          }}
        />
        <StaleForm key={settings.staleAfterDays} value={settings.staleAfterDays} onSave={(n) => guard((r) => r.updateSettings({ staleAfterDays: n }), () => `Going quiet threshold set to ${n} days`)} />
      </Card>

      <Card id="profile-links" title="Your profile links" description="Keep the links you share with recruiters in one place, ready to copy into applications. They stay in this browser.">
        <ProfileLinksForm key={JSON.stringify(settings.profileLinks ?? {})} saved={settings.profileLinks ?? {}} onSave={(links) => guard((r) => r.updateSettings({ profileLinks: links }), () => "Profile links saved")} />
      </Card>

      <Card id="workspaces" title="Hiring Team demo" description="A preview of C3 for an internal HR or recruiting team: a hiring dashboard and employee and contractor onboarding, with a fictional company. It doesn't touch your job search data.">
        <Button asChild variant="outline" size="lg" className="w-fit">
          <Link href="/team/">
            <Users aria-hidden="true" />
            Open Hiring Team Demo
          </Link>
        </Button>
      </Card>
      <Card id="stages" title="Pipeline stages" description="Groups are fixed. Rename, reorder, hide or add stages within each group. Stages that still hold opportunities can't be hidden or removed.">
        <StageEditor />
      </Card>

      <Card id="rounds" title="Default interview rounds" description="New opportunities start with these rounds. You can still edit rounds on each opportunity.">
        <RoundsTemplate key={settings.defaultRounds.join("|")} rounds={settings.defaultRounds} onSave={(r) => guard((x) => x.updateSettings({ defaultRounds: r }), () => "Default rounds saved")} />
      </Card>

      <Card id="offer-targets" title="Offer targets" description="Used by the pay fairness check on offers and the pre-check before you accept one. They stay in this browser.">
        <OfferTargets />
      </Card>

      <Card id="ai" title="AI" description="Ask C3 answers questions about your pipeline and prepares changes for you to approve, using your own Anthropic API key. It sends only the fields an answer needs: never contact emails, and no comp when Hide Comp is on.">
        <AiKeySettings />
      </Card>

      <Card id="ai-activity" title="AI activity" description="Every AI request made from this browser: what you asked, the steps taken, and what you decided.">
        <AiActivityLog />
      </Card>

      <Card id="ai-import" title="Add with AI" description="Turn emails, LinkedIn messages and notes into opportunities, activity and interviews using the AI assistant you already use.">
        <AiPromptPanel />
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
          <p className="text-sm text-muted-foreground">Add records from an AI reply or another browser, or restore a full backup. You&apos;ll see what will change and confirm first.</p>
          <ImportPanel />
        </div>
      </Card>

      <p className="text-sm text-muted-foreground">
        C<sup>3</sup> is a personal project. Its design is inspired by ADP, and it is not affiliated with or endorsed by ADP.
      </p>
    </div>
  );
}

function ProfileLinksForm({ saved, onSave }: { saved: ProfileLinks; onSave: (links: ProfileLinks) => void }) {
  const [values, setValues] = useState<ProfileLinks>(saved);
  const [errors, setErrors] = useState<Partial<Record<LinkKind, string>>>({});
  const list = linkList(saved);
  return (
    <div className="grid gap-5">
      {list.length ? (
        <div className="grid gap-1">
          <h3 className="text-sm font-semibold">Saved links</h3>
          <ProfileLinkList links={list} showUrl copy />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No links saved yet. Add your LinkedIn, GitHub or portfolio below, and you can copy them from here when you apply.</p>
      )}
      <form
        noValidate
        className="grid gap-4"
        aria-label="Profile links"
        onSubmit={(e) => {
          e.preventDefault();
          const links = submitLinks(e.currentTarget, values, setErrors);
          if (links) onSave(links);
        }}
      >
        <LinkFields values={values} errors={errors} onChange={setValues} />
        <div className="flex justify-end">
          <Button type="submit" size="lg">
            Save Links
          </Button>
        </div>
      </form>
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
      <Field label="Going Quiet After (Days)" hint="Opportunities waiting on them with no activity this long show as going quiet." error={error} className="w-full max-w-xs">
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

  const moveWithinGroup = (group: StageGroup, from: number, to: number) => {
    const members = stages.filter((s) => s.group === group);
    if (to < 0 || to >= members.length || from === to) return;
    const reordered = arrayMove(members, from, to);
    // Rebuild in fixed group order so groups never interleave.
    const next = STAGE_GROUPS.flatMap((g) => (g === group ? reordered : stages.filter((s) => s.group === g)));
    save(next, `Moved ${members[from].name} to position ${to + 1} of ${members.length} in ${GROUP_LABELS[group]}`);
  };

  return (
    <div className="grid gap-5">
      {STAGE_GROUPS.map((g) => {
        const group = stages.filter((s) => s.group === g);
        return (
          <fieldset key={g} className="grid min-w-0 gap-2">
            <legend className="mb-1 text-sm font-semibold">{GROUP_LABELS[g]}</legend>
            <SortableList
              items={group}
              listLabel={`${GROUP_LABELS[g]} stages`}
              getId={(stage) => stage.id}
              getLabel={(stage) => stage.name}
              onMove={(from, to) => moveWithinGroup(g, from, to)}
              getRemove={(stage) =>
                DEFAULT_IDS.has(stage.id)
                  ? {}
                  : {
                      onRemove: () => save(stages.filter((s) => s.id !== stage.id), `Removed ${stage.name}`),
                      removeDisabled: usage(stage.id) > 0,
                    }
              }
              renderRow={(stage) => {
                const used = usage(stage.id);
                return (
                  <div className="grid gap-2">
                    <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                      <StageName stage={stage} onCommit={(name) => save(stages.map((s) => (s.id === stage.id ? { ...s, name } : s)), `Renamed stage to ${name}`)} />
                      <label className="inline-flex min-h-11 items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-5"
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
                    </div>
                    {used ? (
                      <p id={`used-${stage.id}`} className="text-sm text-muted-foreground">
                        {used} {used === 1 ? "opportunity is" : "opportunities are"} in this stage, so it can&apos;t be hidden or removed.
                      </p>
                    ) : null}
                  </div>
                );
              }}
            />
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
              <Field label={`New ${GROUP_LABELS[g]} Stage`} className="min-w-40 flex-1">
                {(p) => <TextInput {...p} value={newNames[g] ?? ""} onChange={(e) => setNewNames((n) => ({ ...n, [g]: e.target.value }))} />}
              </Field>
              <Button type="submit" variant="outline" size="lg">
                <Plus aria-hidden="true" />
                Add Stage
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
    <Field label="Stage Name">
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
  // Local ids keep rows stable while dragging and editing names.
  const [list, setList] = useState(() => rounds.map((name) => ({ id: newId(), name })));
  const [newName, setNewName] = useState("");
  const names = list.map((r) => r.name);
  const dirty = names.join("|") !== rounds.join("|");
  const add = (name: string) => setList([...list, { id: newId(), name }]);
  return (
    <div className="grid gap-4">
      <SortableList
        items={list}
        listLabel="default interview rounds"
        getId={(r) => r.id}
        getLabel={(r, i) => `Round ${i + 1}, ${r.name || "unnamed"}`}
        onMove={(from, to) => {
          if (to >= 0 && to < list.length) setList(arrayMove(list, from, to));
        }}
        getRemove={(row) => ({ onRemove: () => setList(list.filter((r) => r.id !== row.id)) })}
        renderRow={(row, i) => (
          <Field label={`Round ${i + 1}`}>
            {(p) => (
              <TextInput
                {...p}
                value={row.name}
                onChange={(e) => setList(list.map((r) => (r.id === row.id ? { ...r, name: e.target.value } : r)))}
              />
            )}
          </Field>
        )}
      />
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Add a Round" className="min-w-40 flex-1">
          {(p) => (
            <TextInput
              {...p}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newName.trim()) {
                  e.preventDefault();
                  add(newName.trim());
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
            add(newName.trim());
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
          onClick={() => onSave(names.map((n) => n.trim()).filter(Boolean))}
        >
          Save Default Rounds
        </Button>
      </div>
    </div>
  );
}

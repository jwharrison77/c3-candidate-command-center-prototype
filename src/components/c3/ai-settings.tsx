"use client";

import { useState, type FormEvent } from "react";
import { format } from "date-fns";
import { CircleAlert, CircleCheck, KeyRound, PlugZap, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Field, TextInput } from "@/components/c3/field";
import { DEFAULT_MODEL } from "@/lib/ai/client";
import { useAi } from "@/lib/ai/context";
import { LOG_LIMIT, type LogEntry, type LogKind, type Outcome } from "@/lib/ai/log";
import { useC3 } from "@/lib/store/context";

/** Settings → AI: the person's own key, the model, and a connection test. */
export function AiKeySettings() {
  const ai = useAi();
  const { announce } = useC3();
  const [key, setKey] = useState("");
  const [keyError, setKeyError] = useState<string>();
  const [model, setModel] = useState(ai.model);
  const [modelError, setModelError] = useState<string>();
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [testing, setTesting] = useState(false);

  if (ai.isDemo) {
    return (
      <p className="rounded-lg bg-notice-bg p-3 text-sm text-notice-fg">
        In demo mode, Ask C3 uses sample answers from fictional data and never contacts Anthropic. Exit demo mode to add your own key.
      </p>
    );
  }

  const saveKey = (e: FormEvent) => {
    e.preventDefault();
    const k = key.trim();
    if (!k) return setKeyError("Enter your API key.");
    if (!k.startsWith("sk-ant-")) return setKeyError("That doesn't look like an Anthropic API key. Keys start with sk-ant-. Copy it again from the Anthropic Console.");
    setKeyError(undefined);
    ai.saveKey(k);
    setKey("");
    setTest(null);
    announce("API key saved in this browser");
  };

  const saveModel = (e: FormEvent) => {
    e.preventDefault();
    const m = model.trim();
    if (!/^[a-z0-9][a-z0-9.\-]*$/.test(m)) return setModelError("Enter a model name like claude-sonnet-5-5: lowercase letters, numbers and dashes.");
    setModelError(undefined);
    ai.setModel(m);
    setTest(null);
    announce(`Model set to ${m}`);
  };

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    const r = await ai.checkConnection(key);
    setTesting(false);
    setTest(r.ok ? { ok: true, text: `Connected. ${ai.model} (${r.name}) is available to this key.` } : { ok: false, text: r.error.message });
  };

  return (
    <div className="grid gap-5">
      <p id="ai-key-note" className="rounded-lg bg-notice-bg p-3 text-sm text-notice-fg">
        Your key stays in this browser. Anyone with access to this browser profile can use it. Set a monthly spend limit in the Anthropic Console.
      </p>
      <p className="text-sm text-muted-foreground" role="status">
        {ai.hasKey ? (
          <span className="inline-flex items-center gap-1.5">
            <CircleCheck aria-hidden="true" className="size-4 text-up" />
            A key is saved in this browser.
          </span>
        ) : (
          "No key saved yet. Without one, Ask C3 is off, and the Pipeline Audit still works."
        )}
      </p>

      <form onSubmit={saveKey} noValidate className="grid gap-3">
        <Field
          label="Anthropic API Key"
          hint={ai.hasKey ? "A key is saved. It's never shown again. Enter a new one to replace it." : "Create a key in the Anthropic Console, then paste it here."}
          error={keyError}
        >
          {(p) => (
            <TextInput
              {...p}
              aria-describedby={[p["aria-describedby"], "ai-key-note"].filter(Boolean).join(" ")}
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={key}
              onChange={(e) => setKey(e.target.value)}
            />
          )}
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">
            <KeyRound aria-hidden="true" />
            {ai.hasKey ? "Replace Key" : "Save Key"}
          </Button>
          <Button type="button" variant="outline" disabled={testing || (!ai.hasKey && !key.trim())} onClick={runTest}>
            <PlugZap aria-hidden="true" />
            {testing ? "Testing…" : "Test Connection"}
          </Button>
          {ai.hasKey ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                ai.removeKey();
                setTest(null);
                announce("API key removed from this browser");
              }}
            >
              <Trash2 aria-hidden="true" />
              Remove Key
            </Button>
          ) : null}
        </div>
        <p role="status" className="text-sm">
          {test ? (
            <span className={test.ok ? "inline-flex items-center gap-1.5" : "inline-flex items-start gap-1.5 font-medium text-destructive"}>
              {test.ok ? <CircleCheck aria-hidden="true" className="size-4 shrink-0 text-up" /> : <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
              {test.text}
            </span>
          ) : null}
        </p>
      </form>

      <form onSubmit={saveModel} noValidate className="flex flex-wrap items-end gap-2">
        <Field label="Model" hint={`The default is ${DEFAULT_MODEL}.`} error={modelError} className="w-full max-w-sm">
          {(p) => <TextInput {...p} spellCheck={false} autoComplete="off" value={model} onChange={(e) => setModel(e.target.value)} />}
        </Field>
        <Button type="submit" variant="outline" size="lg">
          Save Model
        </Button>
      </form>
    </div>
  );
}

const KIND_LABELS: Record<LogKind, string> = { ask: "Ask C3", draft: "Follow-up draft", offer: "Offer explanation", benefits: "Benefits explainer", debrief: "Interview debrief" };
const OUTCOME_LABELS: Record<Outcome, string> = { shown: "Shown, no decision yet", applied: "Applied", edited: "Edited, then applied", cancelled: "Cancelled" };

/** Settings → AI activity: every AI request, kept in this browser, newest first. */
export function AiActivityLog() {
  const ai = useAi();
  const { announce } = useC3();
  const [showAll, setShowAll] = useState(false);
  const entries = showAll ? ai.log : ai.log.slice(0, 20);

  return (
    <div className="grid gap-4">
      <p className="text-sm text-muted-foreground">
        {ai.log.length ? `${ai.log.length} ${ai.log.length === 1 ? "request" : "requests"} recorded.` : "No AI requests yet."} The most recent {LOG_LIMIT} are kept. Your API key is never recorded.
      </p>
      {entries.length ? (
        <ol className="grid gap-3">
          {entries.map((e) => (
            <LogRow key={e.id} entry={e} />
          ))}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed p-4 text-muted-foreground">
          Each time you ask C3 something or draft a follow-up, it&apos;s recorded here with the steps taken and what you decided.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {ai.log.length > 20 ? (
          <Button variant="outline" onClick={() => setShowAll(!showAll)}>
            {showAll ? "Show Fewer" : `Show All ${ai.log.length}`}
          </Button>
        ) : null}
        {ai.log.length ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline">
                <Trash2 aria-hidden="true" />
                Clear Log
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Clear the AI activity log?</AlertDialogTitle>
                <AlertDialogDescription>
                  This permanently deletes the record of {ai.log.length} AI {ai.log.length === 1 ? "request" : "requests"} from this browser. It can&apos;t be undone. Your opportunities and other data aren&apos;t affected.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Keep Log</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => {
                    ai.clearLog();
                    announce("AI activity log cleared");
                  }}
                >
                  Clear Log
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : null}
      </div>
    </div>
  );
}

function LogRow({ entry: e }: { entry: LogEntry }) {
  return (
    <li className="grid gap-1 rounded-lg border p-3 text-sm">
      <p className="flex flex-wrap gap-x-2 text-muted-foreground">
        <time dateTime={e.at}>{format(new Date(e.at), "MMM d, yyyy 'at' h:mm a")}</time>
        <span>· {KIND_LABELS[e.kind]}</span>
      </p>
      <p className="font-medium">{e.prompt}</p>
      <p>
        <span className="text-muted-foreground">Tools: </span>
        {e.tools.length ? [...new Set(e.tools)].join(", ") : "none"}
      </p>
      {e.proposals.map((p, i) => (
        <p key={i}>
          <span className="text-muted-foreground">Proposed: </span>
          {p.summary}. <span className="font-medium">{OUTCOME_LABELS[p.outcome]}</span>
        </p>
      ))}
      {e.error ? (
        <p className="flex items-start gap-1.5 text-destructive">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {e.error}
        </p>
      ) : null}
    </li>
  );
}

"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { CircleAlert, KeyRound, RotateCcw, SendHorizontal, Sparkles, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { AssistantMessage } from "@/components/c3/ask/ask-parts";
import { useAi } from "@/lib/ai/context";
import { useC3 } from "@/lib/store/context";

export const SUGGESTED_PROMPTS = ["Who's waiting on me?", "What's going quiet?", "Prep me for my next interview", "Which resume is getting responses?"];

/** Progress text appears only when a reply takes longer than 400ms (Doherty Threshold). */
const PROGRESS_DELAY_MS = 400;

export function AskPanel() {
  const ai = useAi();
  return (
    <Sheet open={ai.panelOpen} onOpenChange={(open) => (open ? ai.openAsk() : ai.closeAsk())}>
      {/* Content unmounts on close, so focus handling starts fresh each time. */}
      {ai.panelOpen ? <PanelBody /> : null}
    </Sheet>
  );
}

function PanelBody() {
  const ai = useAi();
  const { enterDemo } = useC3();
  const [input, setInput] = useState("");
  const [showProgress, setShowProgress] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // Opened from a shortcut or the command bar as well as the header button, so restore focus ourselves.
  const [returnTo] = useState(() => document.activeElement as HTMLElement | null);

  const submit = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || ai.pending) return;
    setInput("");
    const ok = await ai.send(prompt);
    // Never lose what was typed: a failed request puts it back.
    if (!ok) setInput((current) => current || prompt);
  };

  useEffect(() => {
    if (!ai.pending) return;
    const t = window.setTimeout(() => setShowProgress(true), PROGRESS_DELAY_MS);
    return () => {
      window.clearTimeout(t);
      setShowProgress(false);
    };
  }, [ai.pending]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [ai.items.length, ai.pending]);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submit(input);
  };

  const empty = ai.items.length === 0;

  return (
    <SheetContent
      side="right"
      onOpenAutoFocus={(e) => {
        e.preventDefault();
        inputRef.current?.focus();
      }}
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        if (returnTo?.isConnected && returnTo !== document.body) returnTo.focus();
        else document.getElementById("main")?.focus();
      }}
      className="gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg"
      data-ask-panel
    >
      <div className="grid gap-1 border-b px-4 py-3 pr-14">
        <SheetTitle className="flex items-center gap-2 text-lg font-semibold">
          <Sparkles aria-hidden="true" className="size-5 text-insight" />
          Ask C3
        </SheetTitle>
        <SheetDescription className="text-sm text-muted-foreground">
          {ai.isDemo
            ? "Demo mode: sample answers from fictional data. Nothing leaves this browser."
            : "Answers come from your own C3 data. Nothing changes until you approve it."}
        </SheetDescription>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {!ai.available ? (
          <SetupState onDemo={enterDemo} onNavigate={ai.closeAsk} />
        ) : empty ? (
          <div className="grid gap-3">
            <p>Ask about your job search, or ask C3 to make a change for you to approve. Try one of these:</p>
            <ul className="grid gap-2">
              {SUGGESTED_PROMPTS.map((p) => (
                <li key={p}>
                  <Button variant="outline" className="h-auto min-h-11 w-full justify-start py-2 text-left whitespace-normal" onClick={() => void submit(p)} disabled={ai.pending}>
                    {p}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {/* New messages are announced once each, when complete. */}
        <div role="log" aria-live="polite" aria-label="Conversation" className="grid gap-5">
          {ai.items.map((item) =>
            item.role === "user" ? (
              <div key={item.id} className="ml-8 justify-self-end rounded-lg bg-rail px-3 py-2 text-rail-fg">
                <span className="sr-only">You asked: </span>
                {item.text}
              </div>
            ) : item.role === "assistant" ? (
              <div key={item.id} className="grid gap-1">
                <p className="sr-only">Ask C3 replied:</p>
                <AssistantMessage turn={item.turn} logId={item.logId} onNavigate={ai.closeAsk} />
              </div>
            ) : (
              <div key={item.id} className="grid gap-2 rounded-lg border border-destructive/40 bg-card p-3">
                <p className="flex items-start gap-2 font-medium">
                  <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <span>
                    <span className="sr-only">Error: </span>
                    {item.message}
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {item.kind === "no-key" || item.kind === "auth" || item.kind === "model" ? (
                    <Button asChild size="sm" variant="outline">
                      <Link href="/settings/#ai" onClick={ai.closeAsk}>
                        <KeyRound aria-hidden="true" />
                        Open AI Settings
                      </Link>
                    </Button>
                  ) : null}
                  {item.kind !== "no-key" ? (
                    <Button size="sm" variant="outline" disabled={ai.pending} onClick={() => void submit(item.prompt)}>
                      <RotateCcw aria-hidden="true" />
                      Try Again
                    </Button>
                  ) : null}
                </div>
              </div>
            ),
          )}
        </div>

        {ai.pending ? (
          <div className="mt-5 grid gap-2" aria-hidden="true">
            <div className="h-4 w-3/4 rounded bg-muted motion-safe:animate-pulse" />
            <div className="h-4 w-1/2 rounded bg-muted motion-safe:animate-pulse" />
          </div>
        ) : null}
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {ai.pending && showProgress ? (ai.progress ?? "Checking your pipeline…") : ""}
        </p>
        <div ref={endRef} />
      </div>

      <form onSubmit={onSubmit} className="grid gap-2 border-t px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="ask-input" className="font-medium">
            Your Question
          </label>
          {ai.items.length ? (
            <Button type="button" size="sm" variant="ghost" onClick={ai.clearConversation} disabled={ai.pending}>
              <Trash2 aria-hidden="true" />
              Clear Conversation
            </Button>
          ) : null}
        </div>
        <div className="flex items-end gap-2">
          <textarea
            id="ask-input"
            ref={inputRef}
            rows={2}
            value={input}
            disabled={!ai.available}
            aria-describedby="ask-input-hint"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit(input);
              }
            }}
            className="min-h-11 w-full min-w-0 flex-1 resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-base leading-normal placeholder:text-muted-foreground disabled:opacity-60"
            placeholder="Ask about your pipeline…"
          />
          <Button type="submit" size="lg" disabled={!ai.available || ai.pending || !input.trim()}>
            <SendHorizontal aria-hidden="true" />
            Send
          </Button>
        </div>
        <p id="ask-input-hint" className="text-sm text-muted-foreground">
          Enter sends. Shift+Enter adds a line. Escape closes.
        </p>
      </form>
    </SheetContent>
  );
}

function SetupState({ onDemo, onNavigate }: { onDemo: () => void; onNavigate: () => void }) {
  return (
    <div className="grid gap-3 rounded-lg border border-dashed p-4">
      <h3 className="flex items-center gap-2 font-semibold">
        <KeyRound aria-hidden="true" className="size-4" />
        Add an API key to use Ask C3
      </h3>
      <p>
        Ask C3 answers questions about your pipeline and prepares changes for you to approve. It uses your own Anthropic API key, which stays in this browser.
        No key is set yet.
      </p>
      <p>The Pipeline Audit on Today works without a key.</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/settings/#ai" onClick={onNavigate}>
            Add a Key in Settings
          </Link>
        </Button>
        <Button variant="outline" onClick={onDemo}>
          Try It With Demo Data
        </Button>
      </div>
    </div>
  );
}

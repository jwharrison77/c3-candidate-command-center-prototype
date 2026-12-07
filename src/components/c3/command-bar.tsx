"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Briefcase, ChartColumn, CalendarPlus, ListChecks, MessageSquarePlus, Plus, Sparkles } from "lucide-react";
import { defaultFilter } from "cmdk";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { EventForm, InterviewForm, NewOpportunityForm } from "@/components/c3/forms";
import { findStage } from "@/lib/derive";
import type { Opportunity } from "@/lib/schema";
import { useC3, useDoc, type CommandMode } from "@/lib/store/context";
import { useAi } from "@/lib/ai/context";
import { countBySeverity, runAudit } from "@/lib/ai/audit";

type View =
  | { kind: "root" }
  | { kind: "pick"; purpose: "log-event" | "schedule-interview" }
  | { kind: "new-opportunity" }
  | { kind: "log-event"; opportunityId: string }
  | { kind: "schedule-interview"; opportunityId: string };

const ITEM = "min-h-11 data-selected:ring-2 data-selected:ring-ring data-selected:ring-inset";

function viewFor(mode: CommandMode, opportunityId?: string): View {
  if (mode === "new-opportunity") return { kind: "new-opportunity" };
  if (mode === "log-event") return opportunityId ? { kind: "log-event", opportunityId } : { kind: "pick", purpose: "log-event" };
  if (mode === "schedule-interview")
    return opportunityId ? { kind: "schedule-interview", opportunityId } : { kind: "pick", purpose: "schedule-interview" };
  return { kind: "root" };
}

const TITLES: Record<View["kind"], string> = {
  root: "Quick add and search",
  pick: "Choose an opportunity",
  "new-opportunity": "New opportunity",
  "log-event": "Log event",
  "schedule-interview": "Schedule interview",
};

/** "Ask C3: …" matches anything typed, so it ranks below every real match and is the top result only when nothing else matches. */
const ASK_VALUE_PREFIX = "ask c3 ";
function rankAskLast(value: string, search: string, keywords?: string[]): number {
  if (value.startsWith(ASK_VALUE_PREFIX)) return search.trim() ? 0.001 : 1;
  return defaultFilter(value, search, keywords);
}

export function CommandBar() {
  const { command, closeCommand, openCommand } = useC3();
  return (
    <Dialog open={command.open} onOpenChange={(open) => (open ? openCommand() : closeCommand())}>
      {/* Content unmounts on close, so each open starts from the requested view. */}
      {command.open ? <CommandBody initial={viewFor(command.mode, command.opportunityId)} /> : null}
    </Dialog>
  );
}

function CommandBody({ initial }: { initial: View }) {
  const { closeCommand, announce } = useC3();
  const ai = useAi();
  const doc = useDoc();
  const router = useRouter();
  const [view, setView] = useState<View>(initial);
  const [search, setSearch] = useState("");
  const go = (v: View) => {
    setSearch("");
    setView(v);
  };
  // Opened from a shortcut, not a Radix Trigger, so restore focus ourselves on close.
  const [returnTo] = useState(() => document.activeElement as HTMLElement | null);

  if (!doc) return null;
  const opps = [...doc.opportunities].sort((a, b) => a.company.localeCompare(b.company));
  const selected = "opportunityId" in view ? doc.opportunities.find((o) => o.id === view.opportunityId) : undefined;

  const oppItem = (o: Opportunity, onSelect: () => void) => (
    <CommandItem key={o.id} value={`${o.company} ${o.roleTitle} ${o.id}`} onSelect={onSelect} className={ITEM}>
      <Briefcase aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">
        {o.company} <span className="text-muted-foreground">· {o.roleTitle}</span>
      </span>
      <span className="text-sm text-muted-foreground">{findStage(doc, o.stageId)?.name}</span>
    </CommandItem>
  );

  const back = (
    <Button variant="ghost" size="sm" onClick={() => go({ kind: "root" })}>
      <ArrowLeft aria-hidden="true" />
      Back
    </Button>
  );

  return (
      <DialogContent
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          if (returnTo?.isConnected && returnTo !== document.body) returnTo.focus();
          else document.getElementById("main")?.focus();
        }}
        className="top-[10vh] max-h-[85vh] translate-y-0 gap-0 overflow-y-auto p-0 sm:max-w-xl"
        showCloseButton={view.kind !== "root" && view.kind !== "pick"}
      >
        <DialogTitle className={view.kind === "root" || view.kind === "pick" ? "sr-only" : "px-4 pt-4 text-lg"}>
          {view.kind === "log-event" && selected
            ? `Log event: ${selected.company}`
            : view.kind === "schedule-interview" && selected
              ? `Schedule interview: ${selected.company}`
              : TITLES[view.kind]}
        </DialogTitle>
        <DialogDescription className="sr-only">
          Create an opportunity, log an event, schedule an interview, or jump to any opportunity. Press N or Control K to open this from anywhere.
        </DialogDescription>

        {view.kind === "root" || view.kind === "pick" ? (
          <Command key={view.kind} loop filter={rankAskLast} className="rounded-none!">
            <CommandInput
              autoFocus
              value={search}
              onValueChange={setSearch}
              aria-label={view.kind === "pick" ? "Search opportunities" : "Search actions and opportunities"}
              placeholder={view.kind === "pick" ? "Search opportunities…" : "Type an action or a company…"}
            />
            <CommandList className="max-h-[60vh]">
              <CommandEmpty>No matches. Try a company name, or choose New opportunity.</CommandEmpty>
              {view.kind === "root" ? (
                <>
                  <CommandGroup heading="Actions">
                    <CommandItem value="New opportunity add create" onSelect={() => go({ kind: "new-opportunity" })} className={ITEM}>
                      <Plus aria-hidden="true" />
                      New Opportunity
                      <CommandShortcut>N</CommandShortcut>
                    </CommandItem>
                    <CommandItem value="Log event activity" onSelect={() => go({ kind: "pick", purpose: "log-event" })} className={ITEM} disabled={!opps.length}>
                      <MessageSquarePlus aria-hidden="true" />
                      Log Event for an Opportunity
                    </CommandItem>
                    <CommandItem value="Schedule interview" onSelect={() => go({ kind: "pick", purpose: "schedule-interview" })} className={ITEM} disabled={!opps.length}>
                      <CalendarPlus aria-hidden="true" />
                      Schedule Interview
                    </CommandItem>
                    <CommandItem
                      value="Open reports charts built-in custom report"
                      onSelect={() => {
                        closeCommand();
                        router.push("/reports/");
                      }}
                      className={ITEM}
                    >
                      <ChartColumn aria-hidden="true" />
                      Open Reports
                    </CommandItem>
                    <CommandItem
                      value="Run pipeline audit check issues"
                      onSelect={() => {
                        const at = new Date();
                        ai.markAuditRun(at);
                        const c = countBySeverity(runAudit(doc, at));
                        const total = c.high + c.medium + c.low;
                        closeCommand();
                        router.push("/#audit");
                        announce(total ? `Audit complete: ${total} ${total === 1 ? "issue" : "issues"}, ${c.high} high, ${c.medium} medium, ${c.low} low` : "Audit complete: no issues found");
                      }}
                      className={ITEM}
                    >
                      <ListChecks aria-hidden="true" />
                      Run Audit
                    </CommandItem>
                  </CommandGroup>
                  {opps.length ? (
                    <CommandGroup heading="Jump to">
                      {opps.map((o) =>
                        oppItem(o, () => {
                          closeCommand();
                          router.push(`/opportunity/?id=${o.id}`);
                        }),
                      )}
                    </CommandGroup>
                  ) : null}
                  <CommandGroup heading="Ask C3">
                    {/* Always listed; rankAskLast keeps it below real matches. */}
                    <CommandItem
                      value={`${ASK_VALUE_PREFIX}${search}`}
                      onSelect={() => {
                        closeCommand();
                        ai.openAsk(search);
                      }}
                      className={ITEM}
                    >
                      <Sparkles aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">{search.trim() ? `Ask C3: ${search.trim()}` : "Ask C3"}</span>
                      {ai.singleKeyShortcuts ? <CommandShortcut>/</CommandShortcut> : null}
                    </CommandItem>
                  </CommandGroup>
                </>
              ) : (
                <CommandGroup heading={view.purpose === "log-event" ? "Log an event for…" : "Schedule an interview with…"}>
                  {opps.map((o) => oppItem(o, () => go({ kind: view.purpose, opportunityId: o.id })))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        ) : (
          <div className="grid gap-2 p-4">
            <div>{back}</div>
            {view.kind === "new-opportunity" ? (
              <NewOpportunityForm onDone={() => closeCommand()} onCancel={() => closeCommand()} />
            ) : selected && view.kind === "log-event" ? (
              <EventForm opportunity={selected} onDone={() => closeCommand()} onCancel={() => closeCommand()} />
            ) : selected && view.kind === "schedule-interview" ? (
              <InterviewForm opportunity={selected} onDone={() => closeCommand()} onCancel={() => closeCommand()} />
            ) : (
              <p className="text-sm">That opportunity no longer exists.</p>
            )}
          </div>
        )}
      </DialogContent>
  );
}

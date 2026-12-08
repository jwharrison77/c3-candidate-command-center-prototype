"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { ArrowRightLeft, Check, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, NativeSelect } from "@/components/c3/field";
import { CLOSED_REASONS, STAGE_GROUPS, STAGE_IDS, type ClosedReason, type Opportunity } from "@/lib/schema";
import { useActions, useC3, useDoc } from "@/lib/store/context";
import { precheck, type PrecheckWarning } from "@/lib/precheck";
import { PrecheckDialog, StartDetailsDialog, restoreFocus } from "@/components/c3/onboarding/stage-dialogs";

const GROUP_LABELS = { prospecting: "Prospecting", active: "Active", placed: "Placed", closed: "Closed" };

type Step = "precheck" | "reason" | "start";
interface Pending {
  opp: Opportunity;
  stageId: string;
  reason?: ClosedReason;
  step: Step;
  warnings: PrecheckWarning[];
}

/**
 * Moves an opportunity. Big moves (Offer Accepted, Closed, Rejected) get a
 * pre-check first, only when there's something to warn about. Closing asks
 * for a reason; accepting an offer asks for the start date and work state and
 * builds the onboarding checklist. Returns `requestMove` and the dialogs.
 */
/**
 * Where focus goes back to when a move dialog closes: whatever had focus, or,
 * if a menu was still handing focus back (so focus is on the body or in the
 * menu), the visible Move To trigger for this opportunity.
 */
function focusTarget(oppId: string): HTMLElement | null {
  const active = document.activeElement as HTMLElement | null;
  if (active && active !== document.body && !active.closest("[role=menu]")) return active;
  const triggers = Array.from(document.querySelectorAll<HTMLElement>(`[data-move-trigger="${CSS.escape(oppId)}"]`));
  return triggers.find((t) => t.getClientRects().length > 0) ?? null;
}

export function useStageMover(onCancel?: () => void) {
  const { move, guard } = useActions();
  const { celebrate } = useC3();
  const doc = useDoc();
  const [pending, setPending] = useState<Pending | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const nextStep = (stageId: string, reason?: ClosedReason): Step | null =>
    stageId === STAGE_IDS.closed && !reason ? "reason" : stageId === STAGE_IDS.offerAccepted ? "start" : null;

  const finish = useCallback(
    (opp: Opportunity, stageId: string, reason?: ClosedReason) => {
      setPending(null);
      move(opp.id, stageId, reason);
    },
    [move],
  );

  const requestMove = useCallback(
    (opp: Opportunity, stageId: string, reason?: ClosedReason) => {
      if (opp.stageId === stageId || !doc) return;
      const warnings = precheck(doc, opp, stageId, new Date());
      const step: Step | null = warnings.length ? "precheck" : nextStep(stageId, reason);
      if (!step) {
        move(opp.id, stageId, reason);
        return;
      }
      // Defer so a menu that triggered this can return focus first; the
      // dialog then returns focus to that same trigger on close.
      window.setTimeout(() => {
        returnTo.current = focusTarget(opp.id);
        setPending({ opp, stageId, reason, step, warnings });
      }, 0);
    },
    [doc, move],
  );

  const cancel = () => {
    setPending(null);
    onCancel?.();
  };

  const dialog = doc ? (
    <>
      <PrecheckDialog
        doc={doc}
        opportunity={pending?.step === "precheck" ? pending.opp : null}
        targetStageId={pending?.stageId ?? ""}
        warnings={pending?.warnings ?? []}
        returnTo={returnTo}
        onCancel={cancel}
        onContinue={() => {
          if (!pending) return;
          const step = nextStep(pending.stageId, pending.reason);
          if (step) setPending({ ...pending, step });
          else finish(pending.opp, pending.stageId, pending.reason);
        }}
      />
      <CloseReasonDialog
        opportunity={pending?.step === "reason" ? pending.opp : null}
        returnTo={returnTo}
        onCancel={cancel}
        onConfirm={(reason) => {
          if (pending) finish(pending.opp, STAGE_IDS.closed, reason);
        }}
      />
      <StartDetailsDialog
        opportunity={pending?.step === "start" ? pending.opp : null}
        returnTo={returnTo}
        onCancel={cancel}
        onConfirm={(details) => {
          if (!pending) return;
          const opp = pending.opp;
          setPending(null);
          const result = guard(
            (r) => r.acceptOffer(opp.id, details),
            (res) => `${opp.company} moved to Offer Accepted. Checklist created with ${res.tasks.length} tasks. Filled in from this opportunity: ${res.carriedOver.join(", ")}`,
          );
          if (result) celebrate(opp.id);
        }}
      />
    </>
  ) : null;

  return { requestMove, dialog };
}

function CloseReasonDialog({
  opportunity,
  returnTo,
  onConfirm,
  onCancel,
}: {
  opportunity: Opportunity | null;
  returnTo: React.RefObject<HTMLElement | null>;
  onConfirm: (reason: ClosedReason) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState<ClosedReason | "">("");
  const [error, setError] = useState<string>();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!reason) {
      setError("Choose why this opportunity is closed.");
      return;
    }
    onConfirm(reason);
    setReason("");
    setError(undefined);
  };

  return (
    <Dialog
      open={!!opportunity}
      onOpenChange={(open) => {
        if (!open) {
          setReason("");
          setError(undefined);
          onCancel();
        }
      }}
    >
      <DialogContent
        className="sm:max-w-md"
        // No Radix Trigger here. If the card moved, the board refocuses it instead.
        onCloseAutoFocus={(e) => restoreFocus(e, returnTo)}
      >
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Close {opportunity?.company}?</DialogTitle>
            <DialogDescription>
              Pick a reason so your pipeline history stays useful. Choose Rejected instead if they turned you down.
            </DialogDescription>
          </DialogHeader>
          <Field label="Closed Reason" required error={error}>
            {(p) => (
              <NativeSelect {...p} autoFocus value={reason} onChange={(e) => setReason(e.target.value as ClosedReason)}>
                <option value="">Choose a Reason</option>
                {CLOSED_REASONS.map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" size="lg" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" size="lg">
              Close Opportunity
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Single-pointer and keyboard alternative to dragging (WCAG 2.5.7). */
export function MoveToMenu({
  opportunity,
  onMove,
  size = "sm",
  compact = false,
}: {
  opportunity: Opportunity;
  onMove: (opp: Opportunity, stageId: string) => void;
  size?: "sm" | "default" | "lg";
  /** Icon-only trigger for dense layouts such as board cards. */
  compact?: boolean;
}) {
  const doc = useDoc();
  const triggerRef = useRef<HTMLButtonElement>(null);
  if (!doc) return null;
  const stages = doc.workspace.stageConfig.stages;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {compact ? (
          <Button
            ref={triggerRef}
            data-move-trigger={opportunity.id}
            variant="ghost"
            size="icon"
            className="shrink-0 text-muted-foreground"
            aria-label={`Move ${opportunity.company} to another stage`}
          >
            <MoreHorizontal aria-hidden="true" />
          </Button>
        ) : (
          <Button ref={triggerRef} data-move-trigger={opportunity.id} variant="outline" size={size}>
            <ArrowRightLeft aria-hidden="true" />
            <span>Move To</span>
            <span className="sr-only"> another stage: {opportunity.company}</span>
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-64"
        onCloseAutoFocus={(e) => {
          // After a move the card re-mounts in its new column and the board
          // focuses the new trigger; don't send focus to the detached old one.
          // And if the move opened a dialog (pre-check, start details), that
          // dialog keeps focus: the menu finishes closing after it opens.
          if (!triggerRef.current?.isConnected || document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) e.preventDefault();
        }}
      >
        {compact ? (
          <>
            <DropdownMenuLabel className="font-semibold">Move To</DropdownMenuLabel>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {STAGE_GROUPS.map((g, gi) => {
          const groupStages = stages.filter((s) => s.group === g && !s.hidden);
          if (!groupStages.length) return null;
          return (
            <DropdownMenuGroup key={g}>
              {gi > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuLabel className="text-sm text-muted-foreground">{GROUP_LABELS[g]}</DropdownMenuLabel>
              {groupStages.map((s) => {
                const current = s.id === opportunity.stageId;
                return (
                  <DropdownMenuItem
                    key={s.id}
                    disabled={current}
                    textValue={s.name}
                    onSelect={() => onMove(opportunity, s.id)}
                  >
                    {current ? <Check aria-hidden="true" /> : <span aria-hidden="true" className="size-4" />}
                    {s.name}
                    {current ? <span className="sr-only"> (current stage)</span> : null}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuGroup>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

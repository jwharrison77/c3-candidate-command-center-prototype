"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { ArrowRightLeft, Check } from "lucide-react";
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
import { useActions, useDoc } from "@/lib/store/context";

const GROUP_LABELS = { prospecting: "Prospecting", active: "Active", placed: "Placed", closed: "Closed" };

/**
 * Moves an opportunity, prompting for a closed reason when the target is
 * Closed. Returns `requestMove` and the dialog element to render.
 */
export function useStageMover(onCancel?: () => void) {
  const { move } = useActions();
  const [pending, setPending] = useState<Opportunity | null>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const requestMove = useCallback(
    (opp: Opportunity, stageId: string) => {
      if (opp.stageId === stageId) return;
      if (stageId === STAGE_IDS.closed) {
        // Defer so a menu that triggered this can return focus first; the
        // dialog then returns focus to that same trigger on close.
        window.setTimeout(() => {
          returnTo.current = document.activeElement as HTMLElement | null;
          setPending(opp);
        }, 0);
        return;
      }
      move(opp.id, stageId);
    },
    [move],
  );

  const dialog = (
    <CloseReasonDialog
      opportunity={pending}
      returnTo={returnTo}
      onCancel={() => {
        setPending(null);
        onCancel?.();
      }}
      onConfirm={(reason) => {
        if (pending) move(pending.id, STAGE_IDS.closed, reason);
        setPending(null);
      }}
    />
  );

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
        onCloseAutoFocus={(e) => {
          // No Radix Trigger here. If the card moved, the board refocuses it instead.
          e.preventDefault();
          if (returnTo.current?.isConnected) returnTo.current.focus();
        }}
      >
        <form onSubmit={submit} noValidate className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Close {opportunity?.company}?</DialogTitle>
            <DialogDescription>
              Pick a reason so your pipeline history stays useful. Choose Rejected instead if they turned you down.
            </DialogDescription>
          </DialogHeader>
          <Field label="Closed reason" required error={error}>
            {(p) => (
              <NativeSelect {...p} autoFocus value={reason} onChange={(e) => setReason(e.target.value as ClosedReason)}>
                <option value="">Choose a reason</option>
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
              Close opportunity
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
}: {
  opportunity: Opportunity;
  onMove: (opp: Opportunity, stageId: string) => void;
  size?: "sm" | "default" | "lg";
}) {
  const doc = useDoc();
  const triggerRef = useRef<HTMLButtonElement>(null);
  if (!doc) return null;
  const stages = doc.workspace.stageConfig.stages;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={triggerRef} variant="outline" size={size} className="min-h-7">
          <ArrowRightLeft aria-hidden="true" />
          <span>Move to</span>
          <span className="sr-only"> another stage: {opportunity.company}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-60"
        onCloseAutoFocus={(e) => {
          // After a move the card re-mounts in its new column and the board
          // focuses the new trigger; don't send focus to the detached old one.
          if (!triggerRef.current?.isConnected) e.preventDefault();
        }}
      >
        {STAGE_GROUPS.map((g, gi) => {
          const groupStages = stages.filter((s) => s.group === g && !s.hidden);
          if (!groupStages.length) return null;
          return (
            <DropdownMenuGroup key={g}>
              {gi > 0 ? <DropdownMenuSeparator /> : null}
              <DropdownMenuLabel className="text-xs text-muted-foreground">{GROUP_LABELS[g]}</DropdownMenuLabel>
              {groupStages.map((s) => {
                const current = s.id === opportunity.stageId;
                return (
                  <DropdownMenuItem
                    key={s.id}
                    disabled={current}
                    textValue={s.name}
                    onSelect={() => onMove(opportunity, s.id)}
                    className="min-h-8"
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

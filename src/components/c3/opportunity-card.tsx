"use client";

import { forwardRef, type HTMLAttributes } from "react";
import type { DraggableSyntheticListeners } from "@dnd-kit/core";
import { CalendarClock, GripVertical, Layers, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  NextMoveBadge,
  CelebrationBadge,
  FreshnessBadge,
  HoldBadge,
  SourceLabel,
} from "@/components/c3/badges";
import { CompValue } from "@/components/c3/comp";
import { MoveToMenu } from "@/components/c3/move";
import {
  compSummary,
  daysQuiet,
  findStage,
  formatDateTimeWithZone,
  isStale,
  nextInterview,
  roundProgress,
} from "@/lib/derive";
import type { Opportunity } from "@/lib/schema";
import { useC3, useDoc } from "@/lib/store/context";

export interface DragHandleProps {
  attributes: HTMLAttributes<HTMLElement>;
  listeners: DraggableSyntheticListeners;
  setActivatorNodeRef: (el: HTMLElement | null) => void;
}

interface Props {
  opportunity: Opportunity;
  now: Date;
  onOpen: (id: string, trigger: HTMLElement) => void;
  onMove: (opp: Opportunity, stageId: string) => void;
  drag?: DragHandleProps;
  isDragging?: boolean;
  isOverlay?: boolean;
  style?: React.CSSProperties;
}

export const OpportunityCard = forwardRef<HTMLElement, Props>(function OpportunityCard(
  { opportunity: opp, now, onOpen, onMove, drag, isDragging, isOverlay, style },
  ref,
) {
  const doc = useDoc();
  const { celebrating } = useC3();
  if (!doc) return null;
  const stale = isStale(doc, opp, now);
  const quiet = daysQuiet(doc, opp, now);
  const progress = roundProgress(opp);
  const next = nextInterview(doc, opp.id, now);
  const comp = compSummary(opp.comp);
  const stage = findStage(doc, opp.stageId);
  const titleId = `opp-${opp.id}-title`;

  return (
    <article
      ref={ref}
      style={style}
      aria-labelledby={titleId}
      data-opportunity-id={opp.id}
      className={cn(
        "group/card grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 rounded-lg border bg-card p-4 text-card-foreground shadow-xs motion-safe:animate-card-in",
        "motion-safe:transition-shadow motion-safe:duration-150",
        isDragging && !isOverlay && "opacity-40",
        isOverlay && "shadow-lg ring-2 ring-ring",
      )}
    >
      {/* Toolbar row: drag handle, source and the move menu, so the title gets the full card width. */}
      <div className="-mx-2 -mt-2 flex min-h-11 items-center gap-1">
        {drag ? (
          <button
            type="button"
            ref={drag.setActivatorNodeRef}
            {...drag.attributes}
            {...(drag.listeners as HTMLAttributes<HTMLButtonElement>)}
            aria-label={`Drag ${opp.company}, ${opp.roleTitle}`}
            className="inline-flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing"
          >
            <GripVertical aria-hidden="true" className="size-5" />
          </button>
        ) : null}
        <span className={cn("min-w-0 flex-1", !drag && "pl-2")}>
          <SourceLabel source={opp.source} atsName={opp.atsName} />
        </span>
        {!isOverlay ? <MoveToMenu opportunity={opp} onMove={onMove} compact /> : null}
      </div>

      <h3 id={titleId} className="leading-snug">
        <button
          type="button"
          onClick={(e) => onOpen(opp.id, e.currentTarget)}
          className="block min-h-11 w-full min-w-0 rounded-sm text-left break-words hover:underline"
        >
          <span className="block font-semibold">{opp.company}</span>
          <span className="mt-0.5 block text-sm text-muted-foreground">{opp.roleTitle}</span>
        </button>
      </h3>

      <div className="flex flex-wrap gap-2">
        <NextMoveBadge value={opp.ballInCourt} />
        {stale ? <FreshnessBadge days={quiet} /> : null}
        {opp.onHold ? <HoldBadge /> : null}
        {celebrating.has(opp.id) && stage ? <CelebrationBadge stageName={stage.name} /> : null}
      </div>

      {progress || next || comp ? (
        <dl className="grid gap-1.5 text-sm text-muted-foreground">
          {progress ? (
            <div className="flex items-center gap-1.5">
              <Layers aria-hidden="true" className="size-4 shrink-0" />
              <dt className="sr-only">Interview rounds</dt>
              <dd>
                Round {progress.current} of {progress.total}
              </dd>
            </div>
          ) : null}
          {next ? (
            <div className="flex items-center gap-1.5">
              <CalendarClock aria-hidden="true" className="size-4 shrink-0" />
              <dt className="sr-only">Next interview</dt>
              <dd>{formatDateTimeWithZone(new Date(next.start))}</dd>
            </div>
          ) : null}
          {comp ? (
            <div className="flex items-center gap-1.5">
              <Wallet aria-hidden="true" className="size-4 shrink-0" />
              <dt className="sr-only">Compensation</dt>
              <dd>
                <CompValue>{comp}</CompValue>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

    </article>
  );
});

"use client";

import { forwardRef, type HTMLAttributes } from "react";
import type { DraggableSyntheticListeners } from "@dnd-kit/core";
import { CalendarClock, GripVertical, Layers, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  BallBadge,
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
        "group/card grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 rounded-lg border bg-card p-3 text-card-foreground shadow-xs motion-safe:animate-card-in",
        "motion-safe:transition-shadow motion-safe:duration-150",
        isDragging && !isOverlay && "opacity-40",
        isOverlay && "shadow-lg ring-2 ring-ring",
      )}
    >
      <div className="flex items-start gap-1">
        {drag ? (
          <button
            type="button"
            ref={drag.setActivatorNodeRef}
            {...drag.attributes}
            {...(drag.listeners as HTMLAttributes<HTMLButtonElement>)}
            aria-label={`Drag ${opp.company}, ${opp.roleTitle}`}
            className="-ml-1 inline-flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing"
          >
            <GripVertical aria-hidden="true" className="size-4" />
          </button>
        ) : null}
        <h3 id={titleId} className="min-w-0 flex-1 text-sm leading-snug">
          <button
            type="button"
            onClick={(e) => onOpen(opp.id, e.currentTarget)}
            className="block w-full min-w-0 rounded-sm text-left hover:underline"
          >
            <span className="block truncate font-semibold">{opp.company}</span>
            <span className="block text-muted-foreground">{opp.roleTitle}</span>
          </button>
        </h3>
      </div>

      <SourceLabel source={opp.source} atsName={opp.atsName} />

      <div className="flex flex-wrap gap-1.5">
        <BallBadge ball={opp.ballInCourt} />
        {stale ? <FreshnessBadge days={quiet} /> : null}
        {opp.onHold ? <HoldBadge /> : null}
        {celebrating.has(opp.id) && stage ? <CelebrationBadge stageName={stage.name} /> : null}
      </div>

      {progress || next || comp ? (
        <dl className="grid gap-1 text-xs text-muted-foreground">
          {progress ? (
            <div className="flex items-center gap-1.5">
              <Layers aria-hidden="true" className="size-3.5 shrink-0" />
              <dt className="sr-only">Interview rounds</dt>
              <dd>
                Round {progress.current} of {progress.total}
              </dd>
            </div>
          ) : null}
          {next ? (
            <div className="flex items-center gap-1.5">
              <CalendarClock aria-hidden="true" className="size-3.5 shrink-0" />
              <dt className="sr-only">Next interview</dt>
              <dd>{formatDateTimeWithZone(new Date(next.start))}</dd>
            </div>
          ) : null}
          {comp ? (
            <div className="flex items-center gap-1.5">
              <Wallet aria-hidden="true" className="size-3.5 shrink-0" />
              <dt className="sr-only">Compensation</dt>
              <dd>
                <CompValue>{comp}</CompValue>
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {!isOverlay ? (
        <div className="flex justify-end">
          <MoveToMenu opportunity={opp} onMove={onMove} />
        </div>
      ) : null}
    </article>
  );
});

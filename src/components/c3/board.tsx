"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  pointerWithin,
  rectIntersection,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Inbox } from "lucide-react";
import { OpportunityCard } from "@/components/c3/opportunity-card";
import { useStageMover } from "@/components/c3/move";
import { cn } from "@/lib/utils";
import { useMediaQuery, useReducedMotion } from "@/lib/hooks";
import type { Opportunity, Stage } from "@/lib/schema";
import { useDoc, useNow } from "@/lib/store/context";

interface BoardProps {
  /** Main columns, left to right. */
  columns: Stage[];
  /** Prospecting stages, shown in a collapsible column on the left (Active tab only). */
  prospecting?: Stage[];
  onOpen: (id: string, trigger: HTMLElement) => void;
  label: string;
}

const ARROWS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

/** Pointer first, then whichever column the dragged card overlaps most. */
const collisionDetection: CollisionDetection = (args) => {
  if (args.pointerCoordinates) {
    const within = pointerWithin(args);
    if (within.length) return within;
  }
  const hits = rectIntersection(args);
  return hits.length ? hits : closestCenter(args);
};

export function Board({ columns, prospecting, onOpen, label }: BoardProps) {
  const doc = useDoc();
  const now = useNow();
  const wide = useMediaQuery("(min-width: 768px)");
  const reducedMotion = useReducedMotion();
  const pendingFocus = useRef<{ id: string; fromStageId: string; target: "handle" | "menu" } | null>(null);
  const { requestMove, dialog } = useStageMover(() => {
    pendingFocus.current = null;
  });
  const [prospectingOpen, setProspectingOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  // Last stage announced during a drag, so "Picked up…" instructions aren't
  // immediately replaced by "over <the column it started in>".
  const lastOver = useRef<string | null>(null);
  const regionRef = useRef<HTMLHeadingElement>(null);

  const visibleStages = useMemo(
    () => [...(prospecting && prospectingOpen ? prospecting : []), ...columns],
    [columns, prospecting, prospectingOpen],
  );
  const orderRef = useRef<string[]>([]);
  const keyboardTarget = useRef<string | null>(null);
  useLayoutEffect(() => {
    orderRef.current = visibleStages.map((s) => s.id);
  }, [visibleStages]);

  // Keyboard dragging: every arrow key steps to the previous/next stage in visual order.
  const coordinateGetter = useCallback<KeyboardCoordinateGetter>((event, { context }) => {
    if (!ARROWS.includes(event.code)) return undefined;
    event.preventDefault();
    const { active, collisionRect, droppableRects } = context;
    if (!active || !collisionRect) return undefined;
    const order = orderRef.current;
    // Track the target ourselves: `over` lags a render behind fast key presses.
    const currentId = keyboardTarget.current ?? (active.data.current?.stageId as string);
    const idx = order.indexOf(currentId);
    const step = event.code === "ArrowLeft" || event.code === "ArrowUp" ? -1 : 1;
    const targetId = order[Math.min(order.length - 1, Math.max(0, idx + step))];
    const rect = targetId ? droppableRects.get(targetId) : undefined;
    if (!rect) return undefined;
    keyboardTarget.current = targetId;
    return {
      x: rect.left + rect.width / 2 - collisionRect.width / 2,
      y: rect.top + 4,
    };
  }, []);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter }),
  );

  const byStage = useMemo(() => {
    const map = new Map<string, Opportunity[]>();
    for (const o of doc?.opportunities ?? []) {
      const list = map.get(o.stageId) ?? [];
      list.push(o);
      map.set(o.stageId, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.company.localeCompare(b.company));
    return map;
  }, [doc]);

  const stageName = useCallback(
    (id: string | number | undefined) =>
      doc?.workspace.stageConfig.stages.find((s) => s.id === id)?.name ?? "no stage",
    [doc],
  );
  const companyOf = useCallback(
    (id: string | number) => doc?.opportunities.find((o) => o.id === id)?.company ?? "Card",
    [doc],
  );

  const shownStageIds = useMemo(
    () => new Set([...(prospecting ?? []), ...columns].map((s) => s.id)),
    [columns, prospecting],
  );

  const handleMove = useCallback(
    (opp: Opportunity, stageId: string, target: "handle" | "menu") => {
      pendingFocus.current = { id: opp.id, fromStageId: opp.stageId, target };
      requestMove(opp, stageId);
    },
    [requestMove],
  );

  // After a move the card re-mounts in its new column; put focus back on it so
  // keyboard users keep their place. If it left this tab, focus the board heading.
  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    const opp = doc?.opportunities.find((o) => o.id === pending.id);
    if (opp && opp.stageId === pending.fromStageId) return; // not moved (yet)
    if (opp && !prospectingOpen && prospecting?.some((s) => s.id === opp.stageId)) {
      setProspectingOpen(true); // effect re-runs once the column is rendered
      return;
    }
    const frame = requestAnimationFrame(() => {
      pendingFocus.current = null;
      if (opp && shownStageIds.has(opp.stageId)) {
        const card = document.querySelector<HTMLElement>(`[data-opportunity-id="${pending.id}"]`);
        const el =
          pending.target === "handle"
            ? card?.querySelector<HTMLElement>("[aria-roledescription]")
            : card?.querySelector<HTMLElement>("[aria-haspopup]");
        (el ?? card?.querySelector<HTMLElement>("button"))?.focus();
      } else if (opp) {
        regionRef.current?.focus();
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [doc, shownStageIds, prospecting, prospectingOpen]);

  if (!doc) return null;

  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up ${companyOf(active.id)}. Use the arrow keys to move between stages, Space or Enter to drop, Escape to cancel.`,
    onDragOver: ({ active, over }) => {
      const id = over ? String(over.id) : null;
      if (id === lastOver.current) return undefined;
      lastOver.current = id;
      return id ? `${companyOf(active.id)} is over ${stageName(id)}.` : `${companyOf(active.id)} is not over a stage.`;
    },
    // The app's own live region announces the completed move.
    onDragEnd: ({ over }) => (over ? undefined : "Dropped outside a stage. Nothing moved."),
    onDragCancel: ({ active }) => `Move cancelled. ${companyOf(active.id)} stayed put.`,
  };

  const onDragStart = (e: DragStartEvent) => {
    lastOver.current = (e.active.data.current?.stageId as string | undefined) ?? null;
    keyboardTarget.current = lastOver.current;
    setActiveId(String(e.active.id));
  };
  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const opp = doc.opportunities.find((o) => o.id === e.active.id);
    if (opp && e.over && e.over.id !== opp.stageId) handleMove(opp, String(e.over.id), "handle");
  };

  const activeOpp = activeId ? doc.opportunities.find((o) => o.id === activeId) : undefined;
  const prospectCount = (prospecting ?? []).reduce((n, s) => n + (byStage.get(s.id)?.length ?? 0), 0);

  // Small screens and high zoom: a stage-grouped list, no dragging (Move to still works).
  if (!wide) {
    return (
      <section aria-labelledby="board-heading" className="grid gap-6">
        <h2 id="board-heading" ref={regionRef} tabIndex={-1} className="sr-only">
          {label}
        </h2>
        {[...(prospecting ?? []), ...columns].map((stage) => (
          <StageList
            key={stage.id}
            stage={stage}
            items={byStage.get(stage.id) ?? []}
            now={now}
            onOpen={onOpen}
            onMove={(o, s) => handleMove(o, s, "menu")}
          />
        ))}
        {dialog}
      </section>
    );
  }

  return (
    <section aria-labelledby="board-heading" className="min-w-0">
      <h2 id="board-heading" ref={regionRef} tabIndex={-1} className="sr-only">
        {label}
      </h2>
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={() => setActiveId(null)}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              "To move this card, press Space or Enter. Use the arrow keys to choose a stage, then press Space or Enter to drop it, or Escape to cancel. You can also use the card menu.",
          },
        }}
      >
        <div className="relative flex min-h-[60vh] flex-wrap items-start gap-3 pb-4" role="presentation">
          {prospecting ? (
            prospectingOpen ? (
              <div className="flex min-w-52 flex-1 basis-52 flex-col gap-3 self-stretch rounded-lg border border-dashed bg-surface p-3">
                <button
                  type="button"
                  aria-expanded="true"
                  aria-controls="prospecting-stages"
                  onClick={() => setProspectingOpen(false)}
                  className="flex min-h-11 items-center justify-between gap-2 rounded-md px-2 font-semibold hover:bg-muted"
                >
                  <span>Prospecting</span>
                  <ChevronLeft aria-hidden="true" className="size-4" />
                  <span className="sr-only">(collapse)</span>
                </button>
                <div id="prospecting-stages" className="grid gap-3">
                  {prospecting.map((stage) => (
                    <Column
                      key={stage.id}
                      stage={stage}
                      items={byStage.get(stage.id) ?? []}
                      now={now}
                      onOpen={onOpen}
                      onMove={(o, s) => handleMove(o, s, "menu")}
                      compact
                    />
                  ))}
                </div>
              </div>
            ) : (
              <div className="shrink-0 self-stretch">
                <button
                  type="button"
                  aria-expanded="false"
                  aria-controls="prospecting-stages"
                  onClick={() => setProspectingOpen(true)}
                  className="flex h-full min-h-40 w-12 flex-col items-center gap-2 rounded-lg border border-dashed bg-surface py-3 font-semibold hover:bg-muted"
                >
                  <ChevronRight aria-hidden="true" className="size-4" />
                  <span className="[writing-mode:vertical-rl]">Prospecting ({prospectCount})</span>
                  <span className="sr-only">expand</span>
                </button>
              </div>
            )
          ) : null}
          {columns.map((stage) => (
            <Column
              key={stage.id}
              stage={stage}
              items={byStage.get(stage.id) ?? []}
              now={now}
              onOpen={onOpen}
              onMove={(o, s) => handleMove(o, s, "menu")}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={reducedMotion ? null : { duration: 150 }}>
          {activeOpp ? (
            <OpportunityCard opportunity={activeOpp} now={now} onOpen={() => {}} onMove={() => {}} isOverlay />
          ) : null}
        </DragOverlay>
      </DndContext>
      {dialog}
    </section>
  );
}

function Column({
  stage,
  items,
  now,
  onOpen,
  onMove,
  compact,
}: {
  stage: Stage;
  items: Opportunity[];
  now: Date;
  onOpen: BoardProps["onOpen"];
  onMove: (opp: Opportunity, stageId: string) => void;
  compact?: boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  const headingId = `col-${stage.id}`;
  return (
    <section
      ref={setNodeRef}
      aria-labelledby={headingId}
      data-stage-id={stage.id}
      className={cn(
        "flex min-w-0 flex-col gap-3 self-stretch rounded-lg bg-surface p-2 motion-safe:transition-colors motion-safe:duration-150",
        compact ? "w-full" : "min-w-48 flex-1 basis-48",
        isOver && "bg-muted ring-2 ring-ring",
      )}
    >
      <h3 id={headingId} className="flex min-h-8 items-center justify-between gap-2 px-1 font-semibold">
        <span>{stage.name}</span>
        <span className="tabular rounded-full bg-card px-2.5 py-0.5 text-sm font-medium text-muted-foreground">
          {items.length}
          <span className="sr-only"> {items.length === 1 ? "opportunity" : "opportunities"}</span>
        </span>
      </h3>
      {items.length ? (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-labelledby={headingId}>
          {items.map((o) => (
            <li key={o.id}>
              <DraggableCard opportunity={o} now={now} onOpen={onOpen} onMove={onMove} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-start gap-2 rounded-lg border border-dashed px-3 py-5 text-sm text-muted-foreground">
          <Inbox aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          Nothing here yet. Drag a card here, or use a card menu to move it.
        </p>
      )}
    </section>
  );
}

function DraggableCard({
  opportunity,
  now,
  onOpen,
  onMove,
}: {
  opportunity: Opportunity;
  now: Date;
  onOpen: BoardProps["onOpen"];
  onMove: (opp: Opportunity, stageId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: opportunity.id,
    data: { stageId: opportunity.stageId },
  });
  return (
    <OpportunityCard
      ref={setNodeRef}
      opportunity={opportunity}
      now={now}
      onOpen={onOpen}
      onMove={onMove}
      isDragging={isDragging}
      drag={{ attributes, listeners, setActivatorNodeRef }}
    />
  );
}

function StageList({
  stage,
  items,
  now,
  onOpen,
  onMove,
}: {
  stage: Stage;
  items: Opportunity[];
  now: Date;
  onOpen: BoardProps["onOpen"];
  onMove: (opp: Opportunity, stageId: string) => void;
}) {
  const headingId = `list-${stage.id}`;
  return (
    <section aria-labelledby={headingId} data-stage-id={stage.id} className="grid gap-3">
      <h3 id={headingId} className="flex items-center gap-2 text-lg font-semibold">
        {stage.name}
        <span className="rounded-full bg-surface px-2 text-sm font-medium text-muted-foreground">
          {items.length}
          <span className="sr-only"> {items.length === 1 ? "opportunity" : "opportunities"}</span>
        </span>
      </h3>
      {items.length ? (
        <ul className="grid gap-3">
          {items.map((o) => (
            <li key={o.id}>
              <OpportunityCard opportunity={o} now={now} onOpen={onOpen} onMove={onMove} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground">Nothing in {stage.name}.</p>
      )}
    </section>
  );
}

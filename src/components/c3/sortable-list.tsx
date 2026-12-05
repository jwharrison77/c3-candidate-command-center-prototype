"use client";

import { useRef, type ReactNode } from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronUp, GripVertical, MoreHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useReducedMotion } from "@/lib/hooks";
import { cn } from "@/lib/utils";

/** Keep dragged rows on the vertical axis. */
const lockToVertical: Modifier = ({ transform }) => ({ ...transform, x: 0 });

export interface SortableRemove {
  /** Omit to hide Remove for this row. */
  onRemove?: () => void;
  /** Disable Remove (for example, a stage still in use) and say why in the row. */
  removeDisabled?: boolean;
}

/**
 * A reorderable list. Each row gets a drag handle (pointer or keyboard: focus
 * the handle, Space to pick up, arrows to move, Space to drop, Escape to
 * cancel) and a row menu with Move Up / Move Down / Move to Top / Move to
 * Bottom, which is the single-pointer alternative WCAG 2.5.7 requires.
 */
export function SortableList<T>({
  items,
  getId,
  getLabel,
  onMove,
  renderRow,
  getRemove,
  listLabel,
  className,
}: {
  items: T[];
  getId: (item: T) => string;
  getLabel: (item: T, index: number) => string;
  /** Called with the old and new index once a move is committed. */
  onMove: (from: number, to: number) => void;
  renderRow: (item: T, index: number) => ReactNode;
  getRemove?: (item: T, index: number) => SortableRemove;
  /** Used in screen reader announcements, e.g. "interview rounds". */
  listLabel: string;
  className?: string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map(getId);
  const labelFor = (id: string | number) => {
    const i = ids.indexOf(String(id));
    return i === -1 ? "Item" : getLabel(items[i], i);
  };
  const position = (id: string | number | undefined) => (id === undefined ? -1 : ids.indexOf(String(id)) + 1);
  const total = items.length;
  // dnd-kit fires onDragOver straight after pick-up; skip repeats so the
  // "Picked up" instructions are not overwritten before they are read.
  const lastOver = useRef<string | number | null>(null);

  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      lastOver.current = active.id;
      return `Picked up ${labelFor(active.id)}, position ${position(active.id)} of ${total} in ${listLabel}. Use the arrow keys to move, Space to drop, Escape to cancel.`;
    },
    onDragOver: ({ active, over }) => {
      const id = over?.id ?? null;
      if (id === lastOver.current) return undefined;
      lastOver.current = id;
      return over ? `${labelFor(active.id)} is over position ${position(over.id)} of ${total}.` : `${labelFor(active.id)} is not over a position.`;
    },
    onDragEnd: ({ active, over }) =>
      over ? `${labelFor(active.id)} dropped at position ${position(over.id)} of ${total}.` : `${labelFor(active.id)} dropped. Order unchanged.`,
    onDragCancel: ({ active }) => `Move cancelled. ${labelFor(active.id)} returned to position ${position(active.id)}.`,
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from !== -1 && to !== -1) onMove(from, to);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[lockToVertical]}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To reorder, press Space to pick up. Use the up and down arrow keys to move, Space to drop, or Escape to cancel. The row menu also has move options.",
        },
      }}
    >
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ol className={cn("grid gap-3", className)}>
          {items.map((item, i) => (
            <SortableRow
              key={ids[i]}
              id={ids[i]}
              label={getLabel(item, i)}
              index={i}
              total={total}
              onMove={onMove}
              remove={getRemove?.(item, i)}
            >
              {renderRow(item, i)}
            </SortableRow>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({
  id,
  label,
  index,
  total,
  onMove,
  remove,
  children,
}: {
  id: string;
  label: string;
  index: number;
  total: number;
  onMove: (from: number, to: number) => void;
  remove?: SortableRemove;
  children: ReactNode;
}) {
  const reduced = useReducedMotion();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const first = index === 0;
  const last = index === total - 1;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition: reduced ? undefined : transition }}
      className={cn(
        "relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 rounded-lg border bg-card p-3",
        isDragging && "z-10 shadow-lg ring-2 ring-ring",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Reorder ${label}`}
        className="mt-7 inline-flex size-11 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground active:cursor-grabbing"
      >
        <GripVertical aria-hidden="true" className="size-5" />
      </button>

      <div className="min-w-0">{children}</div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="icon-lg" className="mt-7 size-11" aria-label={`More actions for ${label}`}>
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          <DropdownMenuItem disabled={first} onSelect={() => onMove(index, index - 1)}>
            <ChevronUp aria-hidden="true" />
            Move Up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={last} onSelect={() => onMove(index, index + 1)}>
            <ChevronDown aria-hidden="true" />
            Move Down
          </DropdownMenuItem>
          <DropdownMenuItem disabled={first} onSelect={() => onMove(index, 0)}>
            <ArrowUpToLine aria-hidden="true" />
            Move to Top
          </DropdownMenuItem>
          <DropdownMenuItem disabled={last} onSelect={() => onMove(index, total - 1)}>
            <ArrowDownToLine aria-hidden="true" />
            Move to Bottom
          </DropdownMenuItem>
          {remove?.onRemove ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" disabled={remove.removeDisabled} onSelect={remove.onRemove}>
                <Trash2 aria-hidden="true" />
                Remove
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** Move one element of an array to a new index. */
export function arrayMove<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

"use client";

import { useId, type ReactNode } from "react";
import { ChevronsUpDown } from "lucide-react";
import { formatMoneyInput } from "@/lib/derive";
import { cn } from "@/lib/utils";

/**
 * Accessible form field: visible label, "(required)" in text, optional hint,
 * and an error message tied to the control with aria-describedby.
 */
export function Field({
  label,
  required,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: (props: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: true;
    "aria-required"?: true;
    required?: boolean;
  }) => ReactNode;
}) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(" ") || undefined;
  return (
    // content-start keeps the label and control at the top when a neighbour
    // in the same row is taller (from a hint or error), so controls line up.
    // Inside a .field-grid, globals.css lines up label, control and hint rows across the row.
    <div data-field className={cn("grid min-w-0 content-start gap-2", className)}>
      <label htmlFor={id} className="font-medium">
        {label}
        {required ? <span className="font-normal text-muted-foreground"> (required)</span> : null}
      </label>
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
        "aria-required": required ? true : undefined,
      })}
      {hint || error ? (
        <div className="grid content-start gap-2">
          {hint ? (
            <p id={hintId} className="text-sm text-muted-foreground">
              {hint}
            </p>
          ) : null}
          {error ? (
            <p id={errorId} className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const controlBase =
  "w-full min-w-0 rounded-lg border border-input bg-background px-3 text-base text-foreground placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-destructive";

export function TextInput(props: React.ComponentProps<"input">) {
  return <input {...props} className={cn(controlBase, "h-11", props.className)} />;
}

export function TextArea(props: React.ComponentProps<"textarea">) {
  return <textarea rows={3} {...props} className={cn(controlBase, "min-h-24 py-2.5 leading-normal", props.className)} />;
}

/**
 * Text input for a money amount. On blur it tidies the value into accounting
 * format, like $168,000.00. Forms parse it back by stripping "$" and ",".
 */
export function MoneyInput({ value, onValueChange, onBlur, ...props }: Omit<React.ComponentProps<"input">, "value" | "onChange"> & { value: string; onValueChange: (value: string) => void }) {
  return (
    <TextInput
      {...props}
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={(e) => onValueChange(e.target.value)}
      onBlur={(e) => {
        const tidy = formatMoneyInput(value);
        if (tidy !== value) onValueChange(tidy);
        onBlur?.(e);
      }}
    />
  );
}

/**
 * Select: a real <select>, so keyboard, screen reader and phone pickers all
 * work. The arrow sits in its own tile, inset from the edge, that lights up on
 * hover and focus. In browsers with customizable select (appearance:
 * base-select) the option list is styled too; see .c3-select in globals.css.
 * Other browsers keep their own list.
 */
export function NativeSelect({ className, ...props }: React.ComponentProps<"select">) {
  return (
    <div className={cn("c3-select-wrap group relative min-w-0", className)}>
      {/* A long chosen option can run into the padding, so this strip hides it behind the arrow tile. Positioned, so it paints over the select. */}
      <span aria-hidden="true" className="pointer-events-none absolute inset-y-px right-px w-12 rounded-r-lg bg-background" />
      <select {...props} className={cn(controlBase, "c3-select h-11 cursor-pointer appearance-none pr-14 hover:border-insight/60")} />
      <span
        aria-hidden="true"
        className="c3-select-tile pointer-events-none absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-md bg-muted text-muted-foreground transition-colors group-hover:bg-insight/15 group-hover:text-insight group-focus-within:bg-insight/15 group-focus-within:text-insight"
      >
        <ChevronsUpDown className="c3-select-icon size-4" />
      </span>
    </div>
  );
}

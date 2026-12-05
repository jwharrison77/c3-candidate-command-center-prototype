"use client";

import { useId, type ReactNode } from "react";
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
    <div className={cn("grid min-w-0 gap-2", className)}>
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

/** Native select: the most robust option for keyboard and screen reader users. */
export function NativeSelect(props: React.ComponentProps<"select">) {
  return <select {...props} className={cn(controlBase, "h-11 pr-9", props.className)} />;
}

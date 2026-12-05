"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/c3/field";
import { useC3 } from "@/lib/store/context";

/**
 * Copies a prompt for the person's own AI assistant. If the browser blocks
 * clipboard access, the prompt is shown so it can be selected and copied by
 * hand. C3 never sends the prompt anywhere.
 */
export function CopyPromptButton({
  build,
  children,
  variant = "default",
  copiedMessage = "Prompt copied",
}: {
  build: () => string;
  children: ReactNode;
  variant?: "default" | "outline";
  copiedMessage?: string;
}) {
  const { announce } = useC3();
  const fallbackId = useId();
  const fallbackRef = useRef<HTMLTextAreaElement>(null);
  const [fallback, setFallback] = useState<string | null>(null);

  const copy = async () => {
    const prompt = build();
    try {
      await navigator.clipboard.writeText(prompt);
      setFallback(null);
      announce(copiedMessage);
    } catch {
      setFallback(prompt);
      announce("Couldn't copy automatically. The prompt is shown below.");
      requestAnimationFrame(() => fallbackRef.current?.select());
    }
  };

  return (
    <div className="grid min-w-0 gap-3">
      <div>
        <Button size="lg" variant={variant} onClick={copy}>
          <Copy aria-hidden="true" />
          {children}
        </Button>
      </div>
      {fallback ? (
        <div className="grid min-w-0 gap-2">
          <label htmlFor={fallbackId} className="text-sm font-medium">
            AI Prompt
          </label>
          <p className="text-sm text-muted-foreground">Your browser blocked copying. Select the text below and copy it.</p>
          <TextArea id={fallbackId} ref={fallbackRef} readOnly rows={8} value={fallback} className="font-mono" />
        </div>
      ) : null}
    </div>
  );
}

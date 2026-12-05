"use client";

import { useId, useRef, useState } from "react";
import { Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TextArea } from "@/components/c3/field";
import { buildAiPrompt } from "@/lib/ai-prompt";
import { useC3, useDoc } from "@/lib/store/context";

/**
 * Copies a prompt for the AI assistant the person already uses. Nothing is
 * sent anywhere by C3. If the browser blocks clipboard access, the prompt is
 * shown so it can be selected and copied by hand.
 */
export function AiPromptPanel() {
  const doc = useDoc();
  const { announce } = useC3();
  const fallbackId = useId();
  const fallbackRef = useRef<HTMLTextAreaElement>(null);
  const [fallback, setFallback] = useState<string | null>(null);
  if (!doc) return null;

  const copy = async () => {
    const prompt = buildAiPrompt(doc, new Date());
    try {
      await navigator.clipboard.writeText(prompt);
      setFallback(null);
      announce("Prompt copied");
    } catch {
      setFallback(prompt);
      announce("Couldn't copy automatically. The prompt is shown below.");
      requestAnimationFrame(() => fallbackRef.current?.select());
    }
  };

  return (
    <div className="grid min-w-0 gap-4">
      <ol className="grid list-decimal gap-1 pl-5">
        <li>Copy the prompt.</li>
        <li>Paste it into the AI assistant you use, then paste the emails, messages or documents after it.</li>
        <li>
          Copy the JSON it replies with and paste it into Import JSON below, with Add to My Data selected. You&apos;ll review everything before it&apos;s added.
        </li>
      </ol>
      <p className="text-sm text-muted-foreground">
        The prompt includes your stage names and the company and role of each opportunity you track, so the assistant can match them. C3 doesn&apos;t send it anywhere: it only goes where you paste it.
      </p>
      <div>
        <Button size="lg" onClick={copy}>
          <Copy aria-hidden="true" />
          Copy AI Prompt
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

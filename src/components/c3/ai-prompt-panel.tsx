"use client";

import { CopyPromptButton } from "@/components/c3/copy-prompt-button";
import { buildAiPrompt } from "@/lib/ai-prompt";
import { useDoc } from "@/lib/store/context";

/** Settings → Add with AI: copy a prompt that turns pasted text into an import. */
export function AiPromptPanel() {
  const doc = useDoc();
  if (!doc) return null;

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
      <CopyPromptButton build={() => buildAiPrompt(doc, new Date())}>Copy AI Prompt</CopyPromptButton>
    </div>
  );
}

import { z } from "zod";
import { DEFAULT_MODEL } from "@/lib/ai/client";
import { reportSpecSchema } from "@/lib/ai/tools/report";

/**
 * The AI activity log and saved AI state (model, pinned reports, last audit),
 * parsed defensively: bad stored data falls back to empty, never crashes the
 * app. The API key is stored separately and is never part of either.
 */

export const LOG_LIMIT = 200;
export const PIN_LIMIT = 4;

export const OUTCOMES = ["shown", "applied", "edited", "cancelled"] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** What made the request: Ask C3, a follow-up draft, an offer explanation, the benefits explainer or a debrief. */
export const LOG_KINDS = ["ask", "draft", "offer", "benefits", "debrief"] as const;
export type LogKind = (typeof LOG_KINDS)[number];

export const logEntrySchema = z.object({
  id: z.string(),
  at: z.string(),
  kind: z.enum(LOG_KINDS),
  prompt: z.string(),
  tools: z.array(z.string()),
  proposals: z.array(z.object({ summary: z.string(), outcome: z.enum(OUTCOMES) })),
  error: z.string().optional(),
});
export type LogEntry = z.infer<typeof logEntrySchema>;

export function parseLog(raw: string | null): LogEntry[] {
  if (!raw) return [];
  try {
    const parsed = z.array(logEntrySchema).safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data.slice(0, LOG_LIMIT) : [];
  } catch {
    return [];
  }
}

/** Newest first, capped at the most recent 200. */
export function addLogEntry(log: LogEntry[], entry: LogEntry): LogEntry[] {
  return [entry, ...log].slice(0, LOG_LIMIT);
}

export function setOutcome(log: LogEntry[], id: string, outcome: Outcome): LogEntry[] {
  return log.map((e) => (e.id === id ? { ...e, proposals: e.proposals.map((p) => ({ ...p, outcome })) } : e));
}

export const aiStateSchema = z.object({
  model: z.string().trim().min(1).default(DEFAULT_MODEL),
  pinned: z.array(z.object({ id: z.string(), spec: reportSpecSchema })).max(PIN_LIMIT).default([]),
  /** yyyy-MM-dd of the last audit run, for the once-a-day automatic run. */
  lastAuditDay: z.string().optional(),
  lastAuditAt: z.string().optional(),
});
export type AiState = z.output<typeof aiStateSchema>;

export function parseAiState(raw: string | null): AiState {
  try {
    const parsed = aiStateSchema.safeParse(raw ? JSON.parse(raw) : {});
    if (parsed.success) return parsed.data;
  } catch {
    // fall through
  }
  return aiStateSchema.parse({});
}

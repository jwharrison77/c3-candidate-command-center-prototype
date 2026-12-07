import Anthropic from "@anthropic-ai/sdk";

/**
 * The only module that calls a model. Everything else talks to an AiTransport,
 * so Phase 1 can swap this browser client for a server function (and demo mode
 * and tests use a local fake) without touching the UI.
 *
 * Bring your own key: GitHub Pages can't hold a secret, so the person's own
 * key calls the Messages API straight from their browser. The key is never
 * logged and never put in an error message.
 */

export type BetaMessage = Anthropic.Beta.Messages.BetaMessage;
export type BetaMessageParam = Anthropic.Beta.Messages.BetaMessageParam;
export type BetaTool = Anthropic.Beta.Messages.BetaTool;
export type BetaContentBlockParam = Anthropic.Beta.Messages.BetaContentBlockParam;
export type BetaToolResultBlockParam = Anthropic.Beta.Messages.BetaToolResultBlockParam;

export const DEFAULT_MODEL = "claude-sonnet-5-5";

export interface AiRequest {
  system: string;
  messages: BetaMessageParam[];
  tools: BetaTool[];
}

export interface AiTransport {
  readonly kind: "anthropic" | "demo" | "test";
  send(req: AiRequest, signal?: AbortSignal): Promise<BetaMessage>;
}

export type AiErrorKind = "no-key" | "auth" | "rate-limit" | "network" | "model" | "malformed" | "refusal" | "other";

/** A failure with a plain-language message that says what to do next. */
export class AiError extends Error {
  constructor(
    readonly kind: AiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export const AI_ERROR_MESSAGES: Record<AiErrorKind, string> = {
  "no-key": "Add your Anthropic API key in Settings to use Ask C3.",
  auth: "Your API key wasn't accepted. Check it in Settings, or create a new key in the Anthropic Console.",
  "rate-limit": "Anthropic is getting too many requests from this key right now. Wait a minute, then try again.",
  network: "Couldn't reach Anthropic. Check your internet connection, then try again.",
  model: "That model isn't available to your key. Check the model name in Settings.",
  malformed: "The assistant's reply didn't match what C3 expected, so nothing was shown or changed. Try again, or rephrase the question.",
  refusal: "The assistant declined this request. Try rephrasing it.",
  other: "Something went wrong while asking the assistant. Nothing was changed. Try again.",
};

/** Map any thrown value to an AiError. Never includes request headers or the key. */
export function toAiError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  // Connection errors (including timeouts) extend APIError, so check them first.
  if (err instanceof Anthropic.APIConnectionError) return new AiError("network", AI_ERROR_MESSAGES.network);
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return new AiError("auth", AI_ERROR_MESSAGES.auth);
  if (err instanceof Anthropic.RateLimitError) return new AiError("rate-limit", AI_ERROR_MESSAGES["rate-limit"]);
  if (err instanceof Anthropic.NotFoundError) return new AiError("model", AI_ERROR_MESSAGES.model);
  if (err instanceof Anthropic.APIError && err.status === 529) return new AiError("rate-limit", "Anthropic is busy right now. Wait a minute, then try again.");
  if (err instanceof TypeError) return new AiError("network", AI_ERROR_MESSAGES.network);
  return new AiError("other", AI_ERROR_MESSAGES.other);
}

/**
 * Models that take an effort setting and server-side refusal fallbacks. Other
 * model names the person types get a plain request.
 */
const CURRENT_MODELS = new Set(["claude-sonnet-5-5", "claude-opus-5-5", "claude-fable-5-2"]);

function client(apiKey: string): Anthropic {
  // The SDK refuses to run in a browser unless told to; that's the point of bring-your-own-key here.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 120_000 });
}

export function anthropicTransport(apiKey: string, model: string): AiTransport {
  const c = client(apiKey);
  const current = CURRENT_MODELS.has(model);
  return {
    kind: "anthropic",
    async send(req, signal) {
      try {
        return await c.beta.messages.create(
          {
            model,
            max_tokens: 16000,
            system: req.system,
            messages: req.messages,
            tools: req.tools,
            tool_choice: { type: "auto" },
            ...(current
              ? {
                  output_config: { effort: "medium" as const },
                  // If a safety check declines, the API retries on a fallback model in the same call.
                  betas: ["server-side-fallback-2026-07-01"],
                  fallbacks: "default" as const,
                }
              : {}),
          },
          { signal },
        );
      } catch (err) {
        throw toAiError(err);
      }
    },
  };
}

/** Checks the key and model without spending tokens. */
export async function testConnection(apiKey: string, model: string): Promise<{ ok: true; name: string } | { ok: false; error: AiError }> {
  try {
    const m = await client(apiKey).models.retrieve(model);
    return { ok: true, name: m.display_name };
  } catch (err) {
    return { ok: false, error: toAiError(err) };
  }
}

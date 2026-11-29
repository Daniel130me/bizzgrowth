import type { ManagedAiProviderId } from "@/lib/ai-provider-config";

export type GatewayReasoningEffort = "low" | "medium";

const REASONING_TOKEN_HEADROOM = 1024;

/** What is sent as reasoning_effort: the gateway's two levels, or "none" to switch reasoning off. */
type SentReasoningEffort = GatewayReasoningEffort | "none";

type ProviderRequestOptions =
  | {
      max_completion_tokens: number;
      max_tokens?: never;
      thinking?: never;
      reasoning_effort?: SentReasoningEffort;
    }
  | {
      max_tokens: number;
      max_completion_tokens?: never;
      thinking?: { type: "disabled" | "enabled" };
      reasoning_effort?: SentReasoningEffort;
    };

/**
 * The full chat-completions URL for an endpoint the owner configures
 * (NODE71_BASE_URL). Accepts the bare host, the ".../v1" base most
 * OpenAI-compatible servers document, or the full ".../chat/completions" URL.
 * Returns null when nothing usable is set, so the provider is skipped.
 */
export function chatCompletionsUrl(raw: string | undefined | null): string | null {
  const value = (raw ?? "").trim().replace(/^["']|["']$/g, "").replace(/\/+$/, "");
  if (!/^https?:\/\/[^/\s]+/i.test(value)) return null;
  if (/\/chat\/completions$/i.test(value)) return value;
  if (/\/v\d+$/i.test(value)) return `${value}/chat/completions`;
  return `${value}/v1/chat/completions`;
}

/**
 * Translate the gateway's provider-neutral options into each provider's
 * OpenAI-compatible request dialect. Keeping this pure makes new model-family
 * exceptions explicit and regression-testable.
 */
export function providerRequestOptions(
  provider: ManagedAiProviderId,
  model: string,
  maxTokens: number,
  reasoningEffort: GatewayReasoningEffort,
): ProviderRequestOptions {
  if (provider === "openai") {
    // GPT-5.x / o-series are reasoning models: reasoning tokens are billed
    // against max_completion_tokens. Keep the requested output budget available
    // by adding room for hidden reasoning and pin the effort explicitly.
    // Always "low": measured Nov 2026 on gpt-5.4-mini with a 2,600-token
    // consultant answer, "medium" spent the whole 3,624-token budget on
    // reasoning (empty reply, 32 s); "low" answered fully in ~15 s.
    const reasons = /gpt-oss|^gpt-5|^o\d/i.test(model.trim());
    return {
      max_completion_tokens: maxTokens + (reasons ? REASONING_TOKEN_HEADROOM : 0),
      ...(reasons ? { reasoning_effort: "low" as const } : {}),
    };
  }

  if (provider === "z.ai" || provider === "z.ai-free") {
    // GLM-5.3 always thinks (it rejects thinking "disabled") and accepts only
    // reasoning_effort low/high/max. Without "low" it reasoned for 65-107 s on
    // a consultant question — past the gateway timeout; with "low" ~22 s.
    // Reserve extra completion capacity so reasoning does not eat the answer.
    if (/^glm-5\.3(?:-|$)/i.test(model.trim())) {
      return {
        max_tokens: maxTokens + REASONING_TOKEN_HEADROOM,
        thinking: { type: "enabled" },
        reasoning_effort: "low",
      };
    }
    return { max_tokens: maxTokens, thinking: { type: "disabled" } };
  }

  if (provider === "node71") {
    // The owner's own Qwen3.8-27B on Modal (vLLM-style OpenAI-compatible API).
    // Qwen3 thinks by default and its reasoning counts against max_tokens, so
    // a long think could use up the budget and leave a blank answer (as other
    // providers did on 2026-11-25). Reasoning stays OFF ("none", the value the
    // owner tested) for every profile, including quality: the maths is done in
    // code, and on one GPU a long think also risks the time limit. The headroom
    // is a safety margin in case the server thinks anyway; it is only a cap.
    return { max_tokens: maxTokens + REASONING_TOKEN_HEADROOM, reasoning_effort: "none" };
  }

  // gpt-oss (Groq, OpenRouter) counts its reasoning against max_tokens too:
  // without headroom a 700-token chat reply was cut off mid-sentence.
  const reasons = /gpt-oss/i.test(model);
  return {
    max_tokens: maxTokens + (reasons ? REASONING_TOKEN_HEADROOM : 0),
    ...(reasons ? { reasoning_effort: reasoningEffort } : {}),
  };
}

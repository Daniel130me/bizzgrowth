import { describe, expect, test } from "bun:test";
import { chatCompletionsUrl, providerRequestOptions } from "./ai-gateway-request";

describe("AI gateway provider request options", () => {
  test("uses OpenAI's current completion-token parameter", () => {
    expect(providerRequestOptions("openai", "gpt-5.4-mini", 800, "low")).toEqual({
      max_completion_tokens: 1824,
      reasoning_effort: "low",
    });
  });

  test("adds reasoning headroom to a short OpenAI probe budget", () => {
    expect(providerRequestOptions("openai", "gpt-5.4-mini", 20, "low")).toEqual({
      max_completion_tokens: 1044,
      reasoning_effort: "low",
    });
  });

  test("keeps OpenAI reasoning at low even for quality calls", () => {
    expect(providerRequestOptions("openai", "gpt-5.4-mini", 2600, "medium")).toEqual({
      max_completion_tokens: 3624,
      reasoning_effort: "low",
    });
  });

  test("omits reasoning effort for non-reasoning OpenAI models", () => {
    expect(providerRequestOptions("openai", "gpt-4.1-mini", 800, "medium")).toEqual({
      max_completion_tokens: 800,
    });
  });

  test("enables mandatory GLM-5.3 thinking at low effort", () => {
    expect(providerRequestOptions("z.ai", "glm-5.3", 800, "medium")).toEqual({
      max_tokens: 1824,
      thinking: { type: "enabled" },
      reasoning_effort: "low",
    });
  });

  test("gives gpt-oss on Groq reasoning headroom and the requested effort", () => {
    expect(providerRequestOptions("groq", "openai/gpt-oss-120b", 700, "medium")).toEqual({
      max_tokens: 1724,
      reasoning_effort: "medium",
    });
  });

  test("keeps fast non-GLM-5.3 z.ai models non-thinking", () => {
    expect(providerRequestOptions("z.ai", "glm-4.7-flash", 800, "low")).toEqual({
      max_tokens: 800,
      thinking: { type: "disabled" },
    });
  });

  test("treats the free z.ai entry like z.ai", () => {
    expect(providerRequestOptions("z.ai-free", "glm-4.7-flash", 800, "low")).toEqual({
      max_tokens: 800,
      thinking: { type: "disabled" },
    });
  });

  test("preserves the existing OpenAI-compatible default", () => {
    expect(providerRequestOptions("gemini", "gemini-3.5-flash-lite", 800, "low")).toEqual({
      max_tokens: 800,
    });
  });

  test("node71 keeps Qwen reasoning off with headroom, on every profile", () => {
    for (const effort of ["low", "medium"] as const) {
      expect(providerRequestOptions("node71", "nellovia-qwen-27b", 800, effort)).toEqual({
        max_tokens: 1824,
        reasoning_effort: "none",
      });
    }
  });
});

describe("chat-completions URL for a configured endpoint", () => {
  test("keeps a full chat/completions URL", () => {
    expect(chatCompletionsUrl("https://x.modal.direct/v1/chat/completions")).toBe("https://x.modal.direct/v1/chat/completions");
  });
  test("adds the path to a /v1 base or a bare host", () => {
    expect(chatCompletionsUrl("https://x.modal.direct/v1/")).toBe("https://x.modal.direct/v1/chat/completions");
    expect(chatCompletionsUrl(" \"https://x.modal.direct\" ")).toBe("https://x.modal.direct/v1/chat/completions");
  });
  test("is null when nothing usable is set", () => {
    expect(chatCompletionsUrl(undefined)).toBeNull();
    expect(chatCompletionsUrl("")).toBeNull();
    expect(chatCompletionsUrl("not a url")).toBeNull();
  });
});

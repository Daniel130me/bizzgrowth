import { describe, expect, mock, test } from "bun:test";

// node71 AI (the owner's own model) first, then one healthy provider. Nothing real is called.
mock.module("server-only", () => ({}));
mock.module("@/lib/ai-provider-config", () => ({
  refreshRuntimeAiProviderConfig: async () => {},
  runtimeAiProviderConfig: () => ({ enabled: true, model: null, credentials: [] }),
  runtimeAiProviderOrder: () => ["node71", "z.ai"],
}));

for (const k of Object.keys(process.env)) {
  if (/_API_KEYS?(_\d+)?$/.test(k) || /^AI_GATEWAY_(TRACE|FAULTS)_FILE$/.test(k) || k.startsWith("NODE71_")) delete process.env[k];
}
process.env.AI_GATEWAY_USAGE_FILE = "off";
process.env.NODE71_API_KEY = "test-node71-key-0001";
process.env.ZAI_API_KEY = "test-zai-key-0001";

const NODE71_URL = "https://node71.test.modal.direct/v1/chat/completions";

/** How node71 behaves in the current test. */
let node71: "ok" | "http500" | "blank" | "hang" = "ok";
let node71Body: Record<string, unknown> | null = null;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === NODE71_URL) {
    node71Body = JSON.parse(String(init?.body ?? "{}"));
    if (node71 === "http500") return json({ error: "boom" }, 500);
    if (node71 === "blank") {
      // What a Qwen reply looks like when reasoning used the whole budget.
      return json({ choices: [{ message: { content: "", reasoning_content: "thinking…" }, finish_reason: "length" }] });
    }
    if (node71 === "hang") {
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("This operation was aborted")));
      });
    }
    return json({
      choices: [{ message: { content: "answer from node71", reasoning_content: null }, finish_reason: "stop" }],
      usage: { prompt_tokens: 7, completion_tokens: 3, reasoning_tokens: 0 },
    });
  }
  if (url.includes("api.z.ai")) return json({ choices: [{ message: { content: "answer from z.ai" } }] });
  throw new Error(`unexpected request to ${url}`);
}) as typeof fetch;

const { gatewayChatComplete } = await import("./ai-gateway");

function reset() {
  (globalThis as { __bizzAiGateway?: { health: Map<string, unknown> } }).__bizzAiGateway?.health.clear();
  node71Body = null;
}

describe("node71 AI in the gateway", () => {
  test("is skipped when NODE71_BASE_URL is not set", async () => {
    reset();
    const result = await gatewayChatComplete("system", "user", { profile: "fast", timeoutMs: 8_000 });
    expect(result.servedBy).toBe("z.ai");
    expect(result.attempts.map((a) => a.routeLabel)).toEqual(["z.ai"]);
    expect(node71Body).toBeNull();
  });

  test("answers at its endpoint with its model and reasoning off", async () => {
    reset();
    process.env.NODE71_BASE_URL = "https://node71.test.modal.direct/v1";
    node71 = "ok";
    const result = await gatewayChatComplete("system", "user", { profile: "quality", maxTokens: 1000, timeoutMs: 8_000 });
    expect(result.text).toBe("answer from node71");
    expect(result.servedBy).toBe("node71 AI");
    expect(result.model).toBe("nellovia-qwen-27b");
    expect(node71Body).toMatchObject({ model: "nellovia-qwen-27b", stream: false, reasoning_effort: "none", max_tokens: 2024 });
    expect(result.usage).toEqual({ promptTokens: 7, completionTokens: 3, totalTokens: 10 });
  });

  test("fails over on a server error", async () => {
    reset();
    node71 = "http500";
    const result = await gatewayChatComplete("system", "user", { profile: "fast", timeoutMs: 8_000 });
    expect(result.servedBy).toBe("z.ai");
    expect(result.attempts[0]).toMatchObject({ routeLabel: "node71 AI", ok: false });
  });

  test("fails over when reasoning left a blank answer", async () => {
    reset();
    node71 = "blank";
    const result = await gatewayChatComplete("system", "user", { profile: "fast", timeoutMs: 8_000 });
    expect(result.text).toBe("answer from z.ai");
    expect(result.attempts[0].error).toBe("empty completion");
  });

  test(
    "a cold start that hangs gets half the time, then the next provider answers",
    async () => {
      reset();
      node71 = "hang";
      const started = Date.now();
      const result = await gatewayChatComplete("system", "user", { profile: "fast", timeoutMs: 6_000 });
      globalThis.fetch = realFetch;
      expect(result.servedBy).toBe("z.ai");
      expect(result.attempts[0].latencyMs).toBeGreaterThanOrEqual(2_800);
      expect(Date.now() - started).toBeLessThan(6_000);
    },
    10_000,
  );
});

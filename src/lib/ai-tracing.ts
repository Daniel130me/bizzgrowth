// Every AI answer, recorded for review in Langfuse — silent for owners, and off entirely
// until LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set.
//
// Each call is filed under the feature that made it ("ask", "diagnosis", "checkup-chat"…)
// and the workspace it was for, with the instructions sent, the answer, the model that
// answered, how long it took, its tokens and any provider that failed first. That is how
// real owners' conversations can be read, weak answers found, and a prompt change checked.
//
// Privacy: this sends owners' business answers and the AI's replies to Langfuse (cloud,
// or your own server via LANGFUSE_BASE_URL). Owners are identified only by internal ids —
// never names or email addresses. Say so in the privacy policy before switching it on.
//
// MUST only be imported from server code.

import { Langfuse } from "langfuse";

/** Which feature, account and workspace an AI call belongs to. */
export interface AiTrace {
  /** The feature, e.g. "ask" or "diagnosis". */
  name: string;
  /** Internal account id (never a name or email). */
  userId?: string;
  /** Groups a workspace's calls together. */
  sessionId?: string;
}

export interface TracedCall {
  trace?: AiTrace;
  system: string;
  user: string;
  text: string | null;
  servedBy?: string;
  model?: string;
  profile: string;
  maxTokens: number;
  startedAt: Date;
  endedAt: Date;
  usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
  attempts: { routeLabel: string; model: string; ok: boolean; latencyMs: number; error?: string }[];
}

const holder = globalThis as unknown as { __nelloviaLangfuse?: Langfuse | null };

function client(): Langfuse | null {
  if (holder.__nelloviaLangfuse !== undefined) return holder.__nelloviaLangfuse;
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY?.trim();
  const secretKey = process.env.LANGFUSE_SECRET_KEY?.trim();
  holder.__nelloviaLangfuse =
    publicKey && secretKey
      ? new Langfuse({
          publicKey,
          secretKey,
          baseUrl: process.env.LANGFUSE_BASE_URL?.trim() || "https://cloud.langfuse.com",
          // Sent in small batches in the background, so an owner never waits for it.
          flushAt: 15,
          flushInterval: 5000,
        })
      : null;
  return holder.__nelloviaLangfuse;
}

/** True when answers are being recorded. */
export function aiTracingEnabled(): boolean {
  return client() !== null;
}

/** Record one AI call. Never throws and never delays the owner: a recording problem is only logged. */
export function traceAiCall(call: TracedCall): void {
  const lf = client();
  if (!lf) return;
  try {
    const failed = call.attempts.filter((a) => !a.ok);
    const trace = lf.trace({
      name: call.trace?.name ?? "ai-call",
      userId: call.trace?.userId,
      sessionId: call.trace?.sessionId,
      tags: [call.trace?.name ?? "ai-call", call.profile],
    });
    trace.generation({
      name: call.trace?.name ?? "ai-call",
      model: call.model,
      modelParameters: { profile: call.profile, maxTokens: call.maxTokens },
      input: [
        { role: "system", content: call.system },
        { role: "user", content: call.user },
      ],
      output: call.text,
      startTime: call.startedAt,
      endTime: call.endedAt,
      usage: call.usage ? { input: call.usage.promptTokens, output: call.usage.completionTokens, total: call.usage.totalTokens } : undefined,
      level: call.text === null ? "ERROR" : failed.length ? "WARNING" : "DEFAULT",
      statusMessage: call.text === null ? "Every provider failed" : failed.length ? `${failed.length} provider(s) failed first` : undefined,
      metadata: {
        servedBy: call.servedBy ?? null,
        attempts: call.attempts.map((a) => ({ route: a.routeLabel, model: a.model, ok: a.ok, ms: a.latencyMs, error: a.error?.slice(0, 200) })),
      },
    });
  } catch (error) {
    console.warn("[ai-tracing] could not record an AI call:", error instanceof Error ? error.message : error);
  }
}

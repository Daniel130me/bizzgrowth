// Error reporting to Sentry — silent for owners, and off entirely until a DSN is set
// (NEXT_PUBLIC_SENTRY_DSN). The Sentry SDK is only loaded once it is switched on, so an
// app without it pays nothing for it.
//
// Privacy: owners' business data never goes to Sentry. Only the error, where it happened
// and which screen was open are sent — no request bodies, cookies, IP addresses, typed
// text or AI answers (see sentry.server.config.ts and the browser setup below).

export const SENTRY_DSN = process.env.NEXT_PUBLIC_SENTRY_DSN ?? "";

/**
 * What Sentry may collect: nothing about the owner or their business. Sentry's defaults
 * record request and response bodies (which hold checkup answers and AI prompts) and AI
 * inputs and outputs — all switched off here, with cookies, headers, query strings and user details.
 */
export const PRIVATE_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [] as never[],
  urlQueryParams: false,
  genAI: { inputs: false, outputs: false },
};

/** Sampled share of requests timed for slowness (errors are always sent). */
export function tracesSampleRate(): number {
  const n = Number(process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE ?? 0.1);
  return Number.isFinite(n) && n >= 0 && n <= 1 ? n : 0.1;
}

/** Report an error that was caught (a screen that crashed, a failed save), with where it happened. */
export function reportError(error: unknown, context: Record<string, string | number | boolean | undefined> = {}): void {
  if (!SENTRY_DSN) return;
  void import("@sentry/nextjs")
    .then((Sentry) => {
      Sentry.withScope((scope) => {
        for (const [k, v] of Object.entries(context)) if (v !== undefined) scope.setTag(k, String(v));
        Sentry.captureException(error);
      });
    })
    .catch(() => {});
}

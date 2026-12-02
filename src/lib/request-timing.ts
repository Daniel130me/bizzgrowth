// Where a slow request spent its time — logged only when it was slow, so a long wait
// (an answer after two minutes, a save after a minute) shows which step caused it
// instead of being guessed at. Also tells a route how much of its time budget is left,
// so a retry is only tried when it can still finish in time.

export interface RequestTimer {
  /** Close the current step under this name. */
  mark(step: string): void;
  /** Milliseconds left of a budget counted from the start of the request. */
  left(budgetMs: number): number;
  /** Log the steps when the request was slow; returns the total time. */
  done(note?: string): number;
}

/** The longest an owner should wait for one AI answer, retries included. */
export const AI_ANSWER_BUDGET_MS = 75_000;
/** A retry is only worth starting with at least this much of the budget left. */
export const MIN_RETRY_MS = 20_000;

/** Requests slower than this are logged with their steps. */
export const SLOW_REQUEST_MS = 10_000;

export function requestTimer(route: string, slowMs = SLOW_REQUEST_MS): RequestTimer {
  const started = Date.now();
  let last = started;
  const steps: string[] = [];
  return {
    mark(step) {
      const now = Date.now();
      steps.push(`${step} ${now - last}ms`);
      last = now;
    },
    left(budgetMs) {
      return budgetMs - (Date.now() - started);
    },
    done(note = "") {
      const total = Date.now() - started;
      if (total >= slowMs) console.warn(`[slow request] ${route} took ${total}ms — ${steps.join(", ") || "no steps marked"}${note ? ` — ${note}` : ""}`);
      return total;
    },
  };
}

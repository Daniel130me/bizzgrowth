// TEST TOOL — development only, never in production.
//
// Opening the app with `?evalTimeTravel=7` makes it behave as if 7 days had
// passed: every date this browser has saved for the business moves 7 days into
// the past (steps, check-ins, number history, timeline, asks…). A tester can
// then play several weeks of an owner's life in one sitting: check-ins come due,
// and history shows real gaps. Dates kept on the server (chat logs) don't move.

import { isSyncedKey } from "./workspace-sync";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const DAY_MS = 86_400_000;

/** Every ISO date or timestamp inside a value, moved `days` days into the past. Nothing else changes. */
export function shiftIsoDates<T>(value: T, days: number): T {
  if (typeof value === "string") {
    if (ISO_TIME.test(value)) {
      const t = Date.parse(value);
      return (Number.isNaN(t) ? value : new Date(t - days * DAY_MS).toISOString()) as T;
    }
    if (ISO_DATE.test(value)) {
      const t = Date.parse(`${value}T12:00:00Z`);
      return (Number.isNaN(t) ? value : new Date(t - days * DAY_MS).toISOString().slice(0, 10)) as T;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((v) => shiftIsoDates(v, days)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, shiftIsoDates(v, days)])) as T;
  }
  return value;
}

/** The number of days asked for in the address, or null (not development, absent or out of range). */
export function timeTravelDays(search: string, env = process.env.NODE_ENV): number | null {
  if (env === "production") return null;
  const raw = new URLSearchParams(search).get("evalTimeTravel");
  if (!raw || !/^\d{1,3}$/.test(raw)) return null;
  const days = Number(raw);
  return days >= 1 && days <= 365 ? days : null;
}

/**
 * Run before the store loads. Moves this browser's saved business dates back by the
 * days in `?evalTimeTravel=`, then removes it from the address so a reload doesn't
 * repeat it. Returns the days moved, or null when nothing was done.
 */
export function applyDevTimeTravel(): number | null {
  if (typeof window === "undefined") return null;
  const days = timeTravelDays(window.location.search);
  if (days === null) return null;
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !isSyncedKey(key)) continue;
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    try {
      const shifted = JSON.stringify(shiftIsoDates(JSON.parse(raw), days));
      if (shifted !== raw) localStorage.setItem(key, shifted);
    } catch {
      // Not JSON: nothing dated to move.
    }
  }
  const params = new URLSearchParams(window.location.search);
  params.delete("evalTimeTravel");
  const query = params.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
  return days;
}

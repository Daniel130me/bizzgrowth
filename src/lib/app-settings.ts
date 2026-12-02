// Switches a platform administrator changes inside the app, stored in "AppSetting"
// (prisma/sql/011_app_setting.sql), so nothing has to change in the hosting environment.
// Reads go through a short cache; a missing table or a database problem gives the default,
// so a switch can never break the feature it controls.
//
// MUST only be imported from server code.

import { db } from "./db";

/** How long a read is reused. A change made on this server applies at once; elsewhere within this. */
const CACHE_MS = 30_000;
const cache = new Map<string, { value: unknown; at: number }>();
let tableMissingLogged = false;

function isMissingTable(error: unknown): boolean {
  const meta = typeof error === "object" && error !== null && "meta" in error ? (error as { meta?: { code?: unknown } }).meta : null;
  const message = error instanceof Error ? error.message : String(error);
  return String(meta?.code ?? "") === "42P01" || message.includes("42P01") || message.includes('"AppSetting" does not exist');
}

export class SettingsNotReadyError extends Error {
  constructor() {
    super("Apply prisma/sql/011_app_setting.sql to change this switch.");
  }
}

/** One setting as stored, uncached — for the admin page. `ready` is false until the table exists. */
export async function readSettingRow(key: string): Promise<{ ready: boolean; value: unknown; updatedAt: Date | null }> {
  try {
    const rows = await db.$queryRaw<{ value: unknown; updatedAt: Date }[]>`
      SELECT "value", "updatedAt" FROM "AppSetting" WHERE "key" = ${key} LIMIT 1`;
    return { ready: true, value: rows[0]?.value, updatedAt: rows[0]?.updatedAt ?? null };
  } catch (error) {
    if (isMissingTable(error)) return { ready: false, value: undefined, updatedAt: null };
    throw error;
  }
}

/** A setting's value, or `fallback` when it isn't set, isn't valid, or can't be read. Never throws. */
export async function readSetting<T>(key: string, fallback: T, valid: (v: unknown) => v is T): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return valid(hit.value) ? hit.value : fallback;
  let value: unknown;
  try {
    const row = await readSettingRow(key);
    value = row.value;
    if (!row.ready && !tableMissingLogged) {
      console.warn("[settings] prisma/sql/011_app_setting.sql is not applied yet — every switch uses its default.");
      tableMissingLogged = true;
    }
  } catch (error) {
    console.warn(`[settings] could not read "${key}", using its default: ${error instanceof Error ? error.message.slice(0, 200) : String(error)}`);
  }
  // Cached either way, so a database problem isn't retried on every request.
  cache.set(key, { value, at: Date.now() });
  return valid(value) ? value : fallback;
}

/** Changes a setting. Throws SettingsNotReadyError until the table exists. */
export async function writeSetting(key: string, value: unknown, userId: string): Promise<void> {
  try {
    await db.$executeRaw`
      INSERT INTO "AppSetting" ("key", "value", "updatedAt", "updatedBy")
      VALUES (${key}, ${JSON.stringify(value)}::jsonb, now(), ${userId})
      ON CONFLICT ("key") DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = now(), "updatedBy" = EXCLUDED."updatedBy"`;
  } catch (error) {
    if (isMissingTable(error)) throw new SettingsNotReadyError();
    throw error;
  }
  cache.set(key, { value, at: Date.now() });
}

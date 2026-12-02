// A record of every calculator use, for the weekly review (Admin → Calculators).
// Written in the background: an owner never waits for it, and a recording problem never
// breaks an answer. Stored in "CalculatorUse" (prisma/sql/010_calculator_use.sql) under
// internal ids only, and always written to the server log as well.
//
// MUST only be imported from server code.

import { randomUUID } from "crypto";
import { readSetting, readSettingRow, writeSetting } from "./app-settings";
import { db } from "./db";
import type { SumRequest, SumResult } from "./calculators";

export type CalculatorUseKind = "done" | "missing" | "refused" | "no-calculator" | "fallback" | "correction";

export interface CalculatorUse {
  feature: string;
  userId?: string;
  workspaceId?: string;
  kind: CalculatorUseKind;
  calc?: string;
  question?: string;
  detail?: string;
  inputs?: unknown;
}

let tableMissingLogged = false;

/** Records uses in the background. Never throws. */
export function recordCalculatorUses(uses: CalculatorUse[]): void {
  for (const u of uses) {
    console.info(`[calculators] ${u.feature} ${u.kind}${u.calc ? ` ${u.calc}` : ""}: ${(u.detail ?? u.question ?? "").slice(0, 200)}`);
    const inputs = u.inputs === undefined ? null : JSON.stringify(u.inputs).slice(0, 4000);
    void db.$executeRaw`
      INSERT INTO "CalculatorUse" ("id", "feature", "userId", "workspaceId", "kind", "calc", "question", "detail", "inputs")
      VALUES (${randomUUID()}, ${u.feature}, ${u.userId ?? null}, ${u.workspaceId ?? null}, ${u.kind}, ${u.calc ?? null},
              ${u.question?.slice(0, 500) ?? null}, ${u.detail?.slice(0, 1000) ?? null}, ${inputs}::jsonb)`.catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('"CalculatorUse" does not exist') || message.includes("42P01")) {
        if (!tableMissingLogged) console.warn("[calculators] prisma/sql/010_calculator_use.sql is not applied yet — uses are only in the server log.");
        tableMissingLogged = true;
      } else {
        console.warn("[calculators] could not record a use:", message.slice(0, 200));
      }
    });
  }
}

// ---- The on/off switch (Admin → Calculators) ------------------------------------------------

const SWITCH_KEY = "calculators";
const isSwitch = (v: unknown): v is { on: boolean } =>
  typeof v === "object" && v !== null && typeof (v as { on?: unknown }).on === "boolean";

/** Calculators are on unless a platform administrator turned them off in Admin → Calculators. */
export async function calculatorsOn(): Promise<boolean> {
  return (await readSetting(SWITCH_KEY, { on: true }, isSwitch)).on;
}

/** The switch as the admin page shows it. `ready` is false until 011_app_setting.sql is applied. */
export async function calculatorSwitch(): Promise<{ on: boolean; ready: boolean; changedAt: Date | null }> {
  const row = await readSettingRow(SWITCH_KEY);
  return { on: isSwitch(row.value) ? row.value.on : true, ready: row.ready, changedAt: row.updatedAt };
}

export async function setCalculatorsOn(on: boolean, adminUserId: string): Promise<void> {
  await writeSetting(SWITCH_KEY, { on }, adminUserId);
  console.info(`[calculators] switched ${on ? "on" : "off"} by an administrator`);
}

/** One record per sum an answer asked for. */
export function usesFromResults(
  base: Pick<CalculatorUse, "feature" | "userId" | "workspaceId" | "question">,
  requests: SumRequest[],
  results: SumResult[],
): CalculatorUse[] {
  return results.map((r, i) => ({
    ...base,
    kind: r.status,
    calc: r.calc,
    detail: r.status === "done" ? r.working : r.status === "missing" ? r.missing.join("; ") : r.status === "refused" ? r.reason : r.need,
    inputs: requests[i],
  }));
}

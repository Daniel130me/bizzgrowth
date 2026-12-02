import { NextRequest, NextResponse } from "next/server";
import { SettingsNotReadyError } from "@/lib/app-settings";
import { isPlatformAdmin } from "@/lib/auth/platform-admin";
import { calculatorSwitch, setCalculatorsOn } from "@/lib/calculator-records";
import { db } from "@/lib/db";
import { MarketHttpError, marketErrorResponse, requireMarketSession } from "@/lib/market-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * The weekly calculator review: how often owners' money questions got an exact figure, and
 * what to fix next — sums no calculator does, figures owners hadn't given, inputs the checks
 * refused, answers that fell back, and owners correcting a figure.
 */

type Count = { label: string; count: number };

function isMissingTable(error: unknown): boolean {
  const meta = typeof error === "object" && error !== null && "meta" in error ? (error as { meta?: { code?: unknown } }).meta : null;
  const message = error instanceof Error ? error.message : "";
  return String(meta?.code ?? "") === "42P01" || message.includes('relation "CalculatorUse" does not exist');
}

async function requireAdmin(request: NextRequest, mutation = false) {
  const session = await requireMarketSession(request, {
    mutation,
    action: mutation ? "admin:calculators:switch" : "admin:calculators:review",
    limit: mutation ? 20 : 120,
  });
  if (!isPlatformAdmin(session)) throw new MarketHttpError(403, "Platform administrator access required.");
  return session;
}

/** Turn the calculators on or off for every owner. Body: { "on": true | false }. */
export async function PUT(request: NextRequest) {
  try {
    const session = await requireAdmin(request, true);
    const body = (await request.json().catch(() => null)) as { on?: unknown } | null;
    if (typeof body?.on !== "boolean") throw new MarketHttpError(400, 'Send { "on": true } or { "on": false }.');
    await setCalculatorsOn(body.on, session.userId);
    return NextResponse.json({ ok: true, switch: await calculatorSwitch() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof SettingsNotReadyError) {
      return NextResponse.json({ ok: false, error: error.message }, { status: 503 });
    }
    return marketErrorResponse(error, "admin:calculators:switch");
  }
}

export async function GET(request: NextRequest) {
  let calculatorsSwitch: Awaited<ReturnType<typeof calculatorSwitch>> | null = null;
  try {
    await requireAdmin(request);
    calculatorsSwitch = await calculatorSwitch();
    const parsed = Number.parseInt(request.nextUrl.searchParams.get("days") ?? "7", 10);
    const days = [7, 30, 90].includes(parsed) ? parsed : 7;
    const since = new Date(Date.now() - days * 86_400_000);

    const top = (kind: string) => db.$queryRaw<{ label: string; count: bigint }[]>`
      SELECT COALESCE("detail", '') AS "label", COUNT(*) AS "count" FROM "CalculatorUse"
      WHERE "kind" = ${kind} AND "createdAt" >= ${since}
      GROUP BY 1 ORDER BY 2 DESC LIMIT 10`;

    const [kinds, calcs, noCalculator, missing, refused, fallbacks, corrections, recent] = await Promise.all([
      db.$queryRaw<{ label: string; count: bigint }[]>`
        SELECT "kind" AS "label", COUNT(*) AS "count" FROM "CalculatorUse" WHERE "createdAt" >= ${since} GROUP BY 1 ORDER BY 2 DESC`,
      db.$queryRaw<{ label: string; count: bigint }[]>`
        SELECT "calc" AS "label", COUNT(*) AS "count" FROM "CalculatorUse"
        WHERE "kind" = 'done' AND "createdAt" >= ${since} GROUP BY 1 ORDER BY 2 DESC`,
      top("no-calculator"),
      top("missing"),
      top("refused"),
      top("fallback"),
      db.$queryRaw<{ question: string | null; detail: string | null; createdAt: Date }[]>`
        SELECT "question", "detail", "createdAt" FROM "CalculatorUse"
        WHERE "kind" = 'correction' AND "createdAt" >= ${since} ORDER BY "createdAt" DESC LIMIT 20`,
      db.$queryRaw<{ feature: string; kind: string; calc: string | null; question: string | null; detail: string | null; createdAt: Date }[]>`
        SELECT "feature", "kind", "calc", "question", "detail", "createdAt" FROM "CalculatorUse"
        WHERE "createdAt" >= ${since} ORDER BY "createdAt" DESC LIMIT 30`,
    ]);

    const counts = (rows: { label: string; count: bigint }[]): Count[] => rows.map((r) => ({ label: r.label, count: Number(r.count) }));
    return NextResponse.json(
      {
        ok: true,
        switch: calculatorsSwitch,
        applied: true,
        days,
        kinds: counts(kinds),
        calcs: counts(calcs),
        noCalculator: counts(noCalculator),
        missing: counts(missing),
        refused: counts(refused),
        fallbacks: counts(fallbacks),
        corrections,
        recent,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (isMissingTable(error)) {
      return NextResponse.json({ ok: true, switch: calculatorsSwitch, applied: false }, { headers: { "Cache-Control": "no-store" } });
    }
    return marketErrorResponse(error, "admin:calculators:review");
  }
}

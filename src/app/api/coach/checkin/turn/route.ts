import { NextRequest, NextResponse } from "next/server";
import { requireAiSession } from "@/lib/ai-route-guard";
import { completeText } from "@/lib/ai";
import { CheckinTurnShape, parseAiJson } from "@/lib/ai-json";
import { CHECKIN_TURN_SYSTEM, checkinTurnPrompt, cleanCheckinTurn, type TurnBody } from "@/lib/checkin-turn";

export const runtime = "nodejs";

/** One turn of a check-in: a reply to what the owner just said (see src/lib/checkin-turn.ts). */
export async function POST(request: NextRequest) {
  const guard = await requireAiSession("coach-checkin-turn");
  if (guard.response) return guard.response;
  try {
    const body = (await request.json()) as TurnBody;
    const ctx = checkinTurnPrompt(body);
    if (!ctx) return NextResponse.json({ ok: false, error: "Nothing to reply to." }, { status: 400 });
    const raw = await completeText(CHECKIN_TURN_SYSTEM, ctx.prompt, { maxTokens: 400, profile: "fast", timeoutMs: 12000, trace: guard.trace });
    const read = parseAiJson(raw, CheckinTurnShape);
    if (raw && !read.ok) console.warn(`[api/coach/checkin/turn] reply did not fit the format: ${read.problem}`);
    const turn = cleanCheckinTurn(read.ok ? read.data : null, ctx);
    if (!turn) return NextResponse.json({ ok: false, error: "No reply" }, { status: 503 });
    return NextResponse.json({ ok: true, ...turn });
  } catch (error) {
    console.error("[api/coach/checkin/turn] error:", error);
    return NextResponse.json({ ok: false, error: "Check-in reply failed" }, { status: 500 });
  }
}

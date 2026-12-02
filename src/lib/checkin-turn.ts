// One turn of a check-in, shared by the API route and the AI quality test: the prompt and the
// cleaning of the model's reply. The route adds sign-in and the gateway call.

import type { BusinessFacts } from "./checkup";
import { NEWS_RE, SERIOUS_RE, type CheckInAnswer, type CheckInKind, type NextStep } from "./coach";
import { HONESTY_RULES, I_VOICE } from "./ai-voice";
import { currencySymbol, plainify } from "./checkup-math";
import { collectAllowedNumbers, dropUngroundedSentences } from "./grounding";
import { rateCostLines } from "./rate-math";

/**
 * One turn of a check-in: the owner just answered, and the reply speaks to what THEY said
 * — not a canned "thanks". When their answer opens something that matters (a new problem,
 * a vague "some", a reason it didn't work), one short follow-up question digs into it before
 * the planned questions go on. The full reading still happens at the end (/api/coach/checkin).
 */
export const CHECKIN_TURN_SYSTEM = `You are Nellovia, the owner's AI business consultant inside the Nellovia app, in the middle of a short check-in about a step they agreed to try. They just answered one question. Reply like a sharp consultant who listens.

YOUR REPLY
- 1-2 short sentences that respond to the substance of what they just said — name it in your own words. Never a generic "thanks" or "good to know" on its own; never repeat their words back.
- If it is good news, say what it suggests. If they didn't do it, no guilt — say what it tells you. If it is vague ("some", "a bit", "not really"), say what you'd need to know.
- If they mention something new and serious for the business (staff leaving, wages late, a customer lost or complaining, money owed, a payment late, a cost jumping, exhaustion), acknowledge it plainly and say it matters more than this step — do not hurry past it.
- Do NOT ask the next planned question: the app asks it after your reply. Never promise a result, never judge.

NEWS YOU ALREADY ANSWERED (when listed): you already said it matters, earlier in this check-in. Do not say it again — respond only to what is new in their latest answer.

"NOT SURE" IS AN ANSWER: when they say they don't know, can't say or would rather not, accept it in a few words and, if it helps, say one simple way they could find out later. followUp is null — never ask again.

FOLLOW-UP QUESTION ("followUp")
- One short question about what they JUST said, only when the answer opens something that changes what to do next: how much, since when, how often, who, or what caused it (e.g. "How much does the bank owe you now, and since when?"). Plain words, answerable in one line.
- null when their answer is clear, when it is a simple tap answer, or when FOLLOW-UPS LEFT is 0.

"urgent": true only when their words describe new trouble that should change the plan (the serious kinds above). Otherwise false.

${I_VOICE}

${HONESTY_RULES}

NUMBERS: use only figures they wrote or that appear below; never work anything out.
PLAIN WORDS: everyday English a market trader understands. No jargon, no emoji, no markdown.

Return ONLY valid JSON: { "reply": "...", "followUp": "..." or null, "urgent": true|false }`;

export interface TurnBody {
  workspaceName?: string;
  currency?: string;
  facts?: Pick<BusinessFacts, "whatTheySell" | "customers" | "bottleneck"> | null;
  challenge?: { title?: string } | null;
  step?: NextStep;
  baseline?: string;
  kind?: CheckInKind;
  day?: number;
  answers?: CheckInAnswer[];
  /** How many follow-up questions this check-in may still ask (at most 2 in all). */
  followUpsLeft?: number;
}

/** "Not sure", "can't say", "rather not": an answer to accept, never to press on. */
export const NOT_SURE_RE = /\b(not sure|no idea|don'?t know|do not know|can'?t (say|tell|right now)|cannot say|rather not|prefer not|skip|siijui|sijui|idk|dunno)\b|^\s*no\b[^.?!]{0,20}\bcan'?t\b/i;

const clip = (v: unknown, cap: number) => (typeof v === "string" ? v.trim().slice(0, cap) : "");

export const MAX_CHECKIN_FOLLOW_UPS = 2;

/** The prompt for the latest answer, or null when there is nothing to reply to. */
export function checkinTurnPrompt(body: TurnBody): { prompt: string; answers: { question: string; answer: string; typed: boolean }[]; followUpsLeft: number } | null {
  const answers = Array.isArray(body.answers)
    ? body.answers
        .filter((a) => a && typeof a.answer === "string" && typeof a.question === "string")
        .slice(-8)
        .map((a) => ({ question: clip(a.question, 240), answer: clip(a.answer, 500), typed: Boolean(a.typed) }))
    : [];
  const latest = answers[answers.length - 1];
  if (!latest || !body.step?.title) return null;
  // "Not sure" is accepted, never pressed on.
  const followUpsLeft = NOT_SURE_RE.test(latest.answer) ? 0 : Math.max(0, Math.min(MAX_CHECKIN_FOLLOW_UPS, Number(body.followUpsLeft ?? 0) || 0));
  const alreadyAnswered = (Array.isArray(body.answers) ? body.answers : []).slice(0, -1).filter((a) => a?.urgent).map((a) => clip(a.answer, 200));
  const cur = currencySymbol(body.currency);
  // A rate they mention in their own words ("the lender wants 5% a month on 590,000"), worked out in code.
  const rateLines = rateCostLines(answers.filter((a) => a.typed).map((a) => a.answer).join("\n"), cur);
  const prompt = [
    `Business: ${clip(body.workspaceName, 120) || "Their business"}${body.facts?.whatTheySell ? ` — ${clip(body.facts.whatTheySell, 160)}` : ""}${body.facts?.customers ? `, serving ${clip(body.facts.customers, 120)}` : ""}. Currency: ${cur}.`,
    body.challenge?.title ? `The challenge they are working on: ${clip(body.challenge.title, 140)}` : "",
    `The step they are trying: ${clip(body.step.title, 160)}${body.step.why ? ` — why: ${clip(body.step.why, 240)}` : ""}${body.step.measure ? ` — measured by: ${clip(body.step.measure, 160)}` : ""}`,
    body.baseline ? `Their starting number: ${clip(body.baseline, 120)}` : "",
    `Check-in: ${body.kind === "end" ? "end of the step" : body.kind === "mid" ? "half-way" : "weekly"}, day ${Number(body.day) || 1}.`,
    "",
    "THE CHECK-IN SO FAR (oldest first):",
    ...answers.slice(0, -1).map((a) => `Q: ${a.question}\nA: ${a.answer}`),
    "",
    `THE QUESTION THEY JUST ANSWERED: ${latest.question}`,
    `THEIR ANSWER (${latest.typed ? "typed in their own words" : "a tap answer"}): ${latest.answer}`,
    alreadyAnswered.length ? `NEWS YOU ALREADY ANSWERED: ${alreadyAnswered.map((a) => `"${a}"`).join("; ")}` : "",
    rateLines.length ? `COMPUTED RATE COST (worked out in code from their words — quote exactly if it helps):\n${rateLines.map((l) => `- ${l}`).join("\n")}` : "",
    `FOLLOW-UPS LEFT: ${followUpsLeft}`,
  ]
    .filter(Boolean)
    .join("\n");
  return { prompt, answers, followUpsLeft };
}

/** The model's reply, checked: no figure they never gave, plain words, a follow-up only when allowed. */
export function cleanCheckinTurn(
  raw: { reply?: unknown; followUp?: unknown; urgent?: unknown } | null,
  ctx: { prompt: string; answers: { answer: string; typed: boolean }[]; followUpsLeft: number },
): { reply: string; followUp: string | null; urgent: boolean } | null {
  if (!raw || typeof raw.reply !== "string" || !raw.reply.trim()) return null;
  const latest = ctx.answers[ctx.answers.length - 1];
  const ownerText = ctx.answers.map((a) => a.answer).join("\n");
  const allowed = collectAllowedNumbers(ctx.prompt);
  const reply = plainify(dropUngroundedSentences(raw.reply.trim(), allowed), ownerText).slice(0, 400);
  if (!reply) return null;
  const followRaw = typeof raw.followUp === "string" ? raw.followUp.trim() : "";
  const followUp =
    ctx.followUpsLeft > 0 && followRaw.endsWith("?") && followRaw.length <= 200 && dropUngroundedSentences(followRaw, allowed) === followRaw
      ? plainify(followRaw, ownerText)
      : null;
  // New trouble in their own words is urgent whatever the model said.
  const urgent = raw.urgent === true || Boolean(latest?.typed && (NEWS_RE.test(latest.answer) || SERIOUS_RE.test(latest.answer)));
  return { reply, followUp, urgent };
}

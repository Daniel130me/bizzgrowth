// How an AI feature uses the calculators (src/lib/calculators.ts): the instructions that let
// the model ask for sums, reading what it asked for, and the results block for its final
// answer. Pure; server-side features import it.

import { SumRequestShape, type SumRequest, type SumResult } from "./calculators";

// Whether calculators are on is a switch in Admin → Calculators: calculatorsOn() in
// calculator-records.ts (server-only).

/** Added to a feature's instructions: how to ask for an exact figure instead of working it out. */
export const CALCULATOR_RULES = `SUMS — EXACT FIGURES FROM NELLOVIA'S CALCULATORS
You never do arithmetic yourself. When a good answer needs a figure that is NOT already in the context or a COMPUTED line — a total, a rise or cut, what a loan costs, how many sales cover a cost, how long cash lasts, which of two options comes out ahead — ask Nellovia's calculators for it in "sums", and STILL write your best answer without that figure in "grounded" (it is used only if the sums can't be done). Then Nellovia works the sums out exactly and asks you for the final answer.
- add_up: {"calc":"add_up","items":[AMOUNT, ...],"per":"month"}
- percent_change: {"calc":"percent_change","base":AMOUNT,"percent":10} (use -10 for a cut), or {"calc":"percent_change","from":AMOUNT,"to":AMOUNT}
- loan_cost: {"calc":"loan_cost","amount":AMOUNT,"rate":5,"ratePer":"month","months":3} ("months" only if they said how long)
- sales_to_cover: {"calc":"sales_to_cover","cost":AMOUNT,"perSale":AMOUNT,"perSaleIs":"price" or "profit"} — "profit" only when they told you what each sale earns after its own costs
- cash_runway: {"calc":"cash_runway","cash":AMOUNT,"spend":AMOUNT,"income":AMOUNT or null}
- compare_options: {"calc":"compare_options","months":3,"options":[{"label":"...","items":[AMOUNT plus "direction":"in" or "out", ...]}, {...}]}
- none: {"calc":"none","need":"the sum you needed, in a few words"} — when no calculator above does it
AMOUNT is {"label":"what it is, in their words, with no figures","amount":36000,"per":"day" | "week" | "month" | "year" | null} — "per": null for a one-off amount. Copy every amount exactly from what they told you or from an earlier sum's result: never estimate, round or invent one. To use the result of an earlier sum in your list, give that AMOUNT "fromSum": 1 (or 2) instead of "amount" — Nellovia fills it in. A total of figures they gave ("two cleaners at 18,000 each") is a sum too: add_up first (list each one: 18,000 and 18,000), then use {"label":"two cleaners' wages","fromSum":1,"per":"month"} in the next sum — never write a total, a share or a new amount yourself. If a sum needs a figure they haven't given, put "amount": null and a label saying exactly what it is — Nellovia will ask them for it. For a daily amount add "daysOpen" from their answers. At most 3 sums; leave "sums" empty when no new figure is needed.
Never mention the calculators, the sums or that a figure is being worked out in what the owner reads ("grounded", "interpretation", "words"): if a figure isn't there yet, give the advice that doesn't depend on it.`;

/** The line describing "sums" in a feature's JSON format. */
export const SUMS_FIELD = `"sums": [] or up to 3 sums (see SUMS) — only when the answer needs a figure that isn't in the context yet`;

/** The sums an answer asked for, and what was wrong with any that didn't fit the format. */
export function readSums(answer: unknown): { sums: SumRequest[]; dropped: string[] } {
  const list = answer && typeof answer === "object" ? (answer as { sums?: unknown }).sums : null;
  const sums: SumRequest[] = [];
  const dropped: string[] = [];
  for (const s of Array.isArray(list) ? list.slice(0, 3) : []) {
    const r = SumRequestShape.safeParse(s);
    if (r.success) {
      sums.push(r.data);
      continue;
    }
    const calc = s && typeof s === "object" && typeof (s as { calc?: unknown }).calc === "string" ? (s as { calc: string }).calc : "?";
    const issues = r.error.issues.slice(0, 3).map((i) => `${i.path.join(".") || "sum"}: ${i.message}`);
    dropped.push(`${calc.slice(0, 40)} (${issues.join("; ")})`);
  }
  return { sums, dropped };
}

/** The sums an answer asked for; malformed ones are left out. */
export function requestedSums(answer: unknown): SumRequest[] {
  return readSums(answer).sums;
}

/** What the model is told when its sums didn't fit the format, so it can send them again. */
export function droppedSumsNote(dropped: string[]): string {
  return `YOUR "sums" DID NOT FIT THE FORMAT, so nothing could be worked out (${dropped.join("; ")}). Send them again exactly as SUMS shows: "calc" must be one of add_up, percent_change, loan_cost, sales_to_cover, cash_runway, compare_options or none; every amount is an AMOUNT object with "amount" as a plain number (180000) or "fromSum"; "per" is "day", "week", "month", "year" or null.`;
}

/** True when the results give the model something to answer with (a figure, or one to ask for). */
export function resultsUsable(results: SumResult[]): boolean {
  return results.some((r) => r.status === "done" || r.status === "missing");
}

/** What the model gets for its final answer. */
export function calculatorResultsBlock(results: SumResult[]): string {
  const done = results.flatMap((r) => (r.status === "done" ? [r.working] : []));
  const missing = [...new Set(results.flatMap((r) => (r.status === "missing" ? r.missing : [])))];
  const refused = results.flatMap((r) => (r.status === "refused" ? [r.reason] : []));
  const none = results.flatMap((r) => (r.status === "no-calculator" ? [r.need] : []));
  return [
    ...(done.length ? ["CALCULATOR RESULTS (worked out in code from their own figures — quote these figures exactly; they are checked):", ...done.map((d) => `- ${d}`)] : []),
    ...(missing.length
      ? [`FIGURES STILL NEEDED: ${missing.join("; ")} — ask them for ${missing.length > 1 ? "these" : "it"} in one short, specific question, and say what you'll work out once you have ${missing.length > 1 ? "them" : "it"}.`]
      : []),
    ...(refused.length ? [`COULD NOT BE WORKED OUT (${refused.join("; ")}) — answer without that figure.`] : []),
    ...(none.length ? [`NO CALCULATOR FOR: ${none.join("; ")} — say plainly that you can't work that out yet.`] : []),
    ...(done.length ? ['In "evidence", a figure from these results has provenance "estimated" (worked out from other values) and source "Worked out from your figures" — never "measured".'] : []),
    'Write your final answer now, using these results. Leave "sums" empty.',
  ].join("\n");
}

/** The working shown to the owner under the answer ("How I worked this out"). */
export function workingsOf(results: SumResult[]): string[] {
  return results.flatMap((r) => (r.status === "done" ? [r.working] : []));
}

/** "No, a contract is 25,000" — the owner correcting a figure an earlier answer used. */
export const CORRECTION_RE = /^\s*(?:no\b|nope\b|not\b|actually\b|wrong\b|that'?s (?:not|wrong)|it'?s (?:not|actually)|i (?:said|meant)\b|correction\b)/i;

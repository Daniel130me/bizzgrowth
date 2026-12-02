// What a rate really costs — worked out in code from figures the owner gave, so
// the model can quote it instead of doing its own maths (or refusing to).
// "5% a month" sounds small; it is 60% a year before any compounding.

import { wordsToDigits } from "./checkup-math";

export interface RateCost {
  /** The rate as they wrote it, per period: 5 for "5% a month". */
  percent: number;
  period: "week" | "month";
  /** Simple yearly rate: 5% a month → 60. */
  simpleYearly: number;
  /** Yearly rate if it is charged again on a growing balance: 5% a month → 79.6. */
  compoundYearly: number;
  /** What the rate costs each period on each amount they named. */
  costs: { amount: number; cost: number }[];
}

const RATE_RE = /(\d+(?:\.\d+)?)\s?%\s*(?:a|per|each|every|\/)\s*(week|month)\b|(\d+(?:\.\d+)?)\s?%\s*(weekly|monthly)\b/i;
// Money amounts: a sign or code, a k/m scale, or a figure in the thousands. Percentages are skipped.
const AMOUNT_RE = /(?:[₦$£€₵¥₹]|\b(?:kshs?|kes|ngn|ghs|zar|usd|inr|rs)\b\.?)?\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?(k|m|bn|thousand|million|billion)?\b(?!\s?%)/gi;

function scale(word?: string): number {
  switch ((word ?? "").toLowerCase()) {
    case "k":
    case "thousand":
      return 1e3;
    case "m":
    case "million":
      return 1e6;
    case "bn":
    case "billion":
      return 1e9;
    default:
      return 1;
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The first "X% a month" (or a week) in the text, with what it costs on the amounts named alongside it; null when there is none. */
export function rateCost(text: string): RateCost | null {
  const t = wordsToDigits(text);
  const m = t.match(RATE_RE);
  if (!m) return null;
  const percent = Number(m[1] ?? m[3]);
  const word = (m[2] ?? m[4] ?? "").toLowerCase();
  const period: "week" | "month" = word.startsWith("week") ? "week" : "month";
  if (!Number.isFinite(percent) || percent <= 0 || percent >= 100) return null;
  const perYear = period === "week" ? 52 : 12;
  const r = percent / 100;
  const amounts: number[] = [];
  for (const a of t.matchAll(AMOUNT_RE)) {
    const value = Number(a[1].replace(/,/g, "")) * scale(a[2]);
    const hasSignal = /[₦$£€₵¥₹]|[a-z]/i.test(a[0].replace(a[1], "")) || value >= 1000;
    if (!hasSignal || !Number.isFinite(value) || value <= 0) continue;
    if (!amounts.includes(value)) amounts.push(value);
    if (amounts.length >= 3) break;
  }
  return {
    percent,
    period,
    simpleYearly: round1(percent * perYear),
    compoundYearly: round1((Math.pow(1 + r, perYear) - 1) * 100),
    costs: amounts.map((amount) => ({ amount, cost: Math.round(amount * r) })),
  };
}

/** The lines a prompt may quote word for word, in the business's currency. */
export function rateCostLines(text: string, cur: string): string[] {
  const c = rateCost(text);
  if (!c) return [];
  const money = (n: number) => `${cur}${n.toLocaleString("en-US")}`;
  const per = c.period === "week" ? "a week" : "a month";
  const lines = [
    `${c.percent}% ${per} is ${c.simpleYearly.toLocaleString("en-US")}% a year (${c.percent}% × ${c.period === "week" ? 52 : 12}), or about ${c.compoundYearly.toLocaleString("en-US")}% a year if it is charged again on a growing balance.`,
  ];
  for (const { amount, cost } of c.costs) lines.push(`On ${money(amount)}, ${c.percent}% ${per} costs ${money(cost)} ${per}.`);
  return lines;
}

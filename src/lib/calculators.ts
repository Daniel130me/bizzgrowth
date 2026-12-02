// Calculators the AI can ask for: exact sums done in code, never by the model.
//
// The AI never runs a sum itself. It asks for one ("sales_to_cover: cost 36,000 a month,
// one contract 45,000 a month") and this code decides: every amount must be a figure the
// owner gave (or the result of an earlier sum), periods must line up, rates must be sensible.
// A missing figure comes back as a question to ask the owner; anything doubtful is refused,
// and the feature then answers as it did before calculators existed.
//
// Pure; client- and server-safe.

import { z } from "zod";
import { ungroundedNumbers, type AllowedNumbers } from "./grounding";

export type Per = "day" | "week" | "month" | "year";
const PERS = ["day", "week", "month", "year"] as const;
const MONTHS_PER: Record<Exclude<Per, "day">, number> = { week: 52 / 12, month: 1, year: 1 / 12 };
const PER_WORD: Record<Per, string> = { day: "a day", week: "a week", month: "a month", year: "a year" };
/** Planning spans the AI may use without the owner saying them. */
const FREE_MONTHS = new Set([1, 3, 6, 12]);

// ---- What the AI may ask for ----------------------------------------------------------------

// Models often write a number the way a person would ("180,000", "KSh 180,000", "15%") or a period
// as "monthly". Those are read as the plain value; anything else is left as written, so the shape
// refuses it. Reading the form never makes up a value: the amount itself is still checked below.
function plainNumber(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.replace(/[\s,]/g, "").replace(/^[^\d.-]+/, "").replace(/%$/, "");
  return /^-?\d+(?:\.\d+)?$/.test(t) ? Number(t) : v;
}
const PER_WORDS: Record<string, Per | null> = {
  daily: "day",
  weekly: "week",
  monthly: "month",
  yearly: "year",
  annually: "year",
  annual: "year",
  once: null,
  "one-off": null,
  "one off": null,
  oneoff: null,
};
function plainPer(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim().toLowerCase().replace(/^(?:per|a|an|each|every)\s+/, "");
  return Object.hasOwn(PER_WORDS, t) ? PER_WORDS[t] : t;
}
const num = () => z.preprocess(plainNumber, z.number().finite());
const perField = () => z.preprocess(plainPer, z.enum(PERS).nullable().optional());
/** A label is only a name: a long one is shortened, not refused. */
const labelField = () => z.string().trim().min(1).transform((s) => s.slice(0, 80));

const AmountShape = z.object({
  label: labelField(),
  /** null: the owner hasn't given this figure — Nellovia asks them for it. */
  amount: z.preprocess(plainNumber, z.number().finite().nullable().optional()),
  /** Use the result of an earlier sum in the same list (1 = the first sum), worked out in code. */
  fromSum: z.preprocess(plainNumber, z.number().int().min(1).max(3).optional()),
  /** null or absent: a one-off amount. */
  per: perField(),
});
export type Amount = z.infer<typeof AmountShape>;

const base = { daysOpen: z.preprocess(plainNumber, z.number().finite().nullable().optional()) };

export const SumRequestShape = z.discriminatedUnion("calc", [
  z.object({ calc: z.literal("add_up"), items: z.array(AmountShape).min(1).max(12), per: perField(), ...base }),
  z.object({
    calc: z.literal("percent_change"),
    base: AmountShape.optional(),
    percent: num().optional(),
    from: AmountShape.optional(),
    to: AmountShape.optional(),
    ...base,
  }),
  z.object({
    calc: z.literal("loan_cost"),
    amount: AmountShape,
    rate: num(),
    ratePer: z.preprocess(plainPer, z.enum(["week", "month", "year"])),
    months: z.preprocess(plainNumber, z.number().finite().nullable().optional()),
    ...base,
  }),
  z.object({ calc: z.literal("sales_to_cover"), cost: AmountShape, perSale: AmountShape, perSaleIs: z.enum(["price", "profit"]), ...base }),
  z.object({ calc: z.literal("cash_runway"), cash: AmountShape, spend: AmountShape, income: AmountShape.nullable().optional(), ...base }),
  z.object({
    calc: z.literal("compare_options"),
    months: num(),
    options: z
      .array(z.object({ label: labelField(), items: z.array(AmountShape.extend({ direction: z.enum(["in", "out"]) })).min(1).max(8) }))
      .min(2)
      .max(3),
    ...base,
  }),
  /** A sum no calculator does — recorded so the next calculator can be chosen from real questions. */
  z.object({ calc: z.literal("none"), need: z.string().trim().min(1).max(160) }),
]);
export type SumRequest = z.infer<typeof SumRequestShape>;
export type CalcId = SumRequest["calc"];

export type SumResult =
  | { calc: CalcId; status: "done"; working: string; values: number[] }
  | { calc: CalcId; status: "missing"; missing: string[] }
  | { calc: CalcId; status: "refused"; reason: string }
  | { calc: "none"; status: "no-calculator"; need: string };

// ---- Checking what goes in ------------------------------------------------------------------

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.max(0.5, Math.abs(b) * 0.005);
}

class Refused extends Error {}
class Missing extends Error {
  constructor(public labels: string[]) {
    super("missing");
  }
}

interface Ctx {
  allowed: AllowedNumbers;
  /** Results of earlier sums in this answer — usable as inputs to later ones. */
  earlier: number[];
  cur: string;
  daysOpen: number | null;
}

function traceable(n: number, ctx: Ctx, kind: "amount" | "percent" = "amount"): boolean {
  const pool = kind === "percent" ? [...ctx.allowed.percents, ...ctx.allowed.values] : [...ctx.allowed.values, ...ctx.earlier];
  return pool.some((v) => near(n, v));
}

/** Every amount must be one the owner gave; a null amount is a figure to ask them for. */
function checkAmounts(amounts: (Amount | null | undefined)[], ctx: Ctx): void {
  const missing = amounts.filter((a): a is Amount => !!a && (a.amount === null || a.amount === undefined)).map((a) => a.label);
  if (missing.length) throw new Missing(missing);
  for (const a of amounts) {
    if (!a) continue;
    // The label is shown to the owner in the working: it may not carry a figure of its own.
    if (ungroundedNumbers(a.label, ctx.allowed).length) throw new Refused(`the label "${a.label}" has a figure they didn't give`);
    if (a.amount === null || a.amount === undefined) continue;
    if (a.amount < 0 || a.amount > 1e12) throw new Refused(`${a.label} is not a sensible amount`);
    if (!traceable(a.amount, ctx)) throw new Refused(`${a.label} (${a.amount}) is not a figure they gave`);
    if (a.per === "day" && ctx.daysOpen === null) throw new Missing(["how many days a month the business is open"]);
  }
}

/** A periodic amount as a monthly figure; null for a one-off amount. */
function monthly(a: Amount, ctx: Ctx): number | null {
  if (!a.per) return null;
  if (a.per === "day") return a.amount! * ctx.daysOpen!;
  return a.amount! * MONTHS_PER[a.per];
}

function money(n: number, cur: string): string {
  const v = Math.round(n);
  return `${cur} ${Math.abs(v).toLocaleString("en-US")}`.replace(/^/, v < 0 ? "minus " : "");
}

function oneDp(n: number): number {
  return Math.round(n * 10) / 10;
}

function given(a: Amount, cur: string): string {
  return `${a.label}: ${money(a.amount!, cur)}${a.per ? ` ${PER_WORD[a.per]}` : ""}`;
}

// ---- The calculators ------------------------------------------------------------------------

function addUp(r: Extract<SumRequest, { calc: "add_up" }>, ctx: Ctx): { working: string; values: number[] } {
  checkAmounts(r.items, ctx);
  const periodic = r.items.filter((i) => i.per);
  if (periodic.length && periodic.length < r.items.length) throw new Refused("it mixes one-off amounts with amounts per day, week, month or year");
  if (!periodic.length) {
    const total = r.items.reduce((s, i) => s + i.amount!, 0);
    return { working: `${r.items.map((i) => given(i, ctx.cur)).join(" + ")} = ${money(total, ctx.cur)} in total`, values: [Math.round(total)] };
  }
  const per = r.per && r.per !== "day" ? r.per : "month";
  const total = r.items.reduce((s, i) => s + monthly(i, ctx)!, 0) / MONTHS_PER[per];
  return { working: `${r.items.map((i) => given(i, ctx.cur)).join(" + ")} = ${money(total, ctx.cur)} ${PER_WORD[per]}`, values: [Math.round(total)] };
}

function percentChange(r: Extract<SumRequest, { calc: "percent_change" }>, ctx: Ctx): { working: string; values: number[] } {
  if (r.base && typeof r.percent === "number") {
    checkAmounts([r.base], ctx);
    if (!traceable(Math.abs(r.percent), ctx, "percent")) throw new Refused(`${r.percent}% is not a figure they gave`);
    if (Math.abs(r.percent) > 1000) throw new Refused("the percentage is not sensible");
    const after = r.base.amount! * (1 + r.percent / 100);
    const diff = after - r.base.amount!;
    const per = r.base.per ? ` ${PER_WORD[r.base.per]}` : "";
    return {
      working: `${given(r.base, ctx.cur)}, ${r.percent >= 0 ? "up" : "down"} ${Math.abs(r.percent)}% = ${money(after, ctx.cur)}${per} (${diff >= 0 ? "" : "minus "}${money(Math.abs(diff), ctx.cur)}${per} ${diff >= 0 ? "more" : "less"})`,
      values: [Math.round(after), Math.round(Math.abs(diff))],
    };
  }
  if (r.from && r.to) {
    checkAmounts([r.from, r.to], ctx);
    if (!!r.from.per !== !!r.to.per) throw new Refused("it compares a one-off amount with an amount per period");
    const a = r.from.per ? monthly(r.from, ctx)! : r.from.amount!;
    const b = r.to.per ? monthly(r.to, ctx)! : r.to.amount!;
    if (a <= 0) throw new Refused("the starting amount is zero");
    const pct = oneDp(((b - a) / a) * 100);
    return { working: `From ${given(r.from, ctx.cur)} to ${given(r.to, ctx.cur)} is ${pct >= 0 ? "a rise" : "a fall"} of ${Math.abs(pct)}%`, values: [Math.abs(pct)] };
  }
  throw new Refused("it needs either an amount and a percentage, or two amounts to compare");
}

function loanCost(r: Extract<SumRequest, { calc: "loan_cost" }>, ctx: Ctx): { working: string; values: number[] } {
  checkAmounts([r.amount], ctx);
  if (r.amount.per) throw new Refused("the amount borrowed must be a one-off amount");
  if (!traceable(r.rate, ctx, "percent")) throw new Refused(`${r.rate}% is not a rate they gave`);
  const m = r.ratePer === "month" ? r.rate : r.ratePer === "week" ? (r.rate * 52) / 12 : r.rate / 12;
  if (!(m > 0) || m > 100) throw new Refused("the rate is not sensible");
  const interest = (r.amount.amount! * m) / 100;
  const simple = oneDp(m * 12);
  const compounded = oneDp((Math.pow(1 + m / 100, 12) - 1) * 100);
  const parts = [`${given(r.amount, ctx.cur)} at ${r.rate}% ${PER_WORD[r.ratePer]} costs ${money(interest, ctx.cur)} a month in interest`];
  const values = [Math.round(interest), simple, compounded];
  if (typeof r.months === "number") {
    if (!(r.months >= 1 && r.months <= 120)) throw new Refused("the number of months is not sensible");
    if (!FREE_MONTHS.has(r.months) && !traceable(r.months, ctx)) throw new Refused(`${r.months} months is not a period they gave`);
    parts.push(`${money(interest * r.months, ctx.cur)} over ${r.months} month${r.months === 1 ? "" : "s"}`);
    values.push(Math.round(interest * r.months));
  }
  parts.push(`that is ${simple}% a year, or ${compounded}% a year if the interest is added on each month`);
  return { working: parts.join("; "), values };
}

function salesToCover(r: Extract<SumRequest, { calc: "sales_to_cover" }>, ctx: Ctx): { working: string; values: number[] } {
  checkAmounts([r.cost, r.perSale], ctx);
  if (r.perSale.amount! <= 0) throw new Refused("each sale brings in nothing");
  const caveat = r.perSaleIs === "price" ? " (counting what each brings in before its own costs, so it covers the cost only if they cost nothing extra to deliver)" : "";
  const cm = monthly(r.cost, ctx);
  const sm = monthly(r.perSale, ctx);
  const head = `${given(r.cost, ctx.cur)}; ${given(r.perSale, ctx.cur)}`;
  if (cm !== null && sm !== null) {
    const n = Math.ceil(cm / sm - 1e-9);
    return { working: `${head} — so ${n} of them cover it${caveat}`, values: [n] };
  }
  if (cm !== null && sm === null) {
    const n = Math.ceil(cm / r.perSale.amount! - 1e-9);
    return { working: `${head} — so ${n} sales a month cover it${caveat}`, values: [n] };
  }
  if (cm === null && sm === null) {
    const n = Math.ceil(r.cost.amount! / r.perSale.amount! - 1e-9);
    return { working: `${head} — so ${n} sales cover it${caveat}`, values: [n] };
  }
  const months = oneDp(r.cost.amount! / sm!);
  return { working: `${head} — so one of them takes about ${months} months to bring that in${caveat}`, values: [months] };
}

function cashRunway(r: Extract<SumRequest, { calc: "cash_runway" }>, ctx: Ctx): { working: string; values: number[] } {
  checkAmounts([r.cash, r.spend, r.income], ctx);
  if (r.cash.per) throw new Refused("the cash in hand must be a one-off amount");
  if (!r.spend.per || (r.income && !r.income.per)) throw new Refused("spending and income must be per day, week, month or year");
  const out = monthly(r.spend, ctx)! - (r.income ? monthly(r.income, ctx)! : 0);
  const head = [given(r.cash, ctx.cur), given(r.spend, ctx.cur), ...(r.income ? [given(r.income, ctx.cur)] : [])].join("; ");
  if (out <= 0) return { working: `${head} — on these figures the cash doesn't run down`, values: [] };
  const months = r.cash.amount! / out;
  if (months > 120) throw new Refused("the result is over 10 years — the figures need checking");
  if (months < 2) {
    const weeks = oneDp((months * 52) / 12);
    return { working: `${head} — it goes down by ${money(out, ctx.cur)} a month, so it lasts about ${weeks} weeks`, values: [weeks, Math.round(out)] };
  }
  return { working: `${head} — it goes down by ${money(out, ctx.cur)} a month, so it lasts about ${oneDp(months)} months`, values: [oneDp(months), Math.round(out)] };
}

function compareOptions(r: Extract<SumRequest, { calc: "compare_options" }>, ctx: Ctx): { working: string; values: number[] } {
  if (!(r.months >= 1 && r.months <= 60)) throw new Refused("the number of months is not sensible");
  if (!FREE_MONTHS.has(r.months) && !traceable(r.months, ctx)) throw new Refused(`${r.months} months is not a period they gave`);
  checkAmounts(r.options.flatMap((o) => o.items), ctx);
  const totals = r.options.map((o) => ({
    label: o.label,
    total: o.items.reduce((s, i) => s + (i.direction === "in" ? 1 : -1) * (i.per ? monthly(i, ctx)! * r.months : i.amount!), 0),
  }));
  const best = [...totals].sort((a, b) => b.total - a.total)[0];
  const second = [...totals].sort((a, b) => b.total - a.total)[1];
  const gap = best.total - second.total;
  return {
    working: `Over ${r.months} month${r.months === 1 ? "" : "s"}: ${totals.map((t) => `${t.label} comes to ${money(t.total, ctx.cur)}`).join("; ")} — ${gap === 0 ? "they come out the same" : `${best.label} is ${money(gap, ctx.cur)} better`}`,
    values: [...totals.map((t) => Math.round(Math.abs(t.total))), Math.round(gap)],
  };
}

// ---- Running them ---------------------------------------------------------------------------

/** The sums (1-based) this one uses the result of. */
function usesSums(v: unknown): number[] {
  if (Array.isArray(v)) return v.flatMap(usesSums);
  if (!v || typeof v !== "object") return [];
  const o = v as Record<string, unknown>;
  return [...(typeof o.fromSum === "number" ? [o.fromSum] : []), ...Object.values(o).flatMap(usesSums)];
}

/**
 * Runs the sums an answer asked for. A sum that uses another's result runs after it, in
 * whatever order they were listed; results come back in the order asked.
 * Never throws: each sum is done, missing a figure, refused, or not something a calculator does.
 */
export function runSums(requests: SumRequest[], allowed: AllowedNumbers, cur: string): SumResult[] {
  const list = requests.slice(0, 3);
  const ctx: Ctx = { allowed, earlier: [], cur, daysOpen: null };
  /** Each sum's main result (a total, the new amount, the monthly interest…), for later sums to use. */
  const mains: (number | undefined)[] = list.map(() => undefined);
  const results: (SumResult | undefined)[] = list.map(() => undefined);
  const waitsFor = (i: number) => usesSums(list[i]).some((n) => n - 1 !== i && n - 1 < list.length && n >= 1 && !results[n - 1]);
  for (let pass = 0; pass < list.length; pass++) {
    list.forEach((_, i) => {
      if (!results[i] && !waitsFor(i)) results[i] = runOne(list[i], i, ctx, mains);
    });
  }
  // Anything left uses itself or goes round in a circle: refused.
  return list.map((asked, i) => results[i] ?? runOne(asked, i, ctx, mains));
}

function runOne(asked: SumRequest, index: number, ctx: Ctx, mains: (number | undefined)[]): SumResult {
  return (() => {
    if (asked.calc === "none") {
      return { calc: "none", status: "no-calculator", need: asked.need };
    }
    try {
      const r = useEarlierResults(asked, mains);
      ctx.daysOpen = null;
      if (typeof r.daysOpen === "number") {
        if (!(r.daysOpen >= 1 && r.daysOpen <= 31) || !traceable(r.daysOpen, ctx)) throw new Refused("the days open is not a figure they gave");
        ctx.daysOpen = r.daysOpen;
      }
      const out =
        r.calc === "add_up" ? addUp(r, ctx)
        : r.calc === "percent_change" ? percentChange(r, ctx)
        : r.calc === "loan_cost" ? loanCost(r, ctx)
        : r.calc === "sales_to_cover" ? salesToCover(r, ctx)
        : r.calc === "cash_runway" ? cashRunway(r, ctx)
        : compareOptions(r, ctx);
      ctx.earlier.push(...out.values);
      mains[index] = out.values[0];
      return { calc: r.calc, status: "done", ...out };
    } catch (error) {
      if (error instanceof Missing) return { calc: asked.calc, status: "missing", missing: error.labels };
      return { calc: asked.calc, status: "refused", reason: error instanceof Refused ? error.message : "it could not be worked out" };
    }
  })();
}

/** A copy of the sum with every "fromSum" amount filled in from that earlier sum's main result. */
function useEarlierResults<T extends Exclude<SumRequest, { calc: "none" }>>(sum: T, mains: (number | undefined)[]): T {
  const fill = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(fill);
    if (!v || typeof v !== "object") return v;
    const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) as Record<string, unknown>;
    if (typeof o.fromSum === "number") {
      const value = mains[o.fromSum - 1];
      if (value === undefined) throw new Refused(`it uses sum ${o.fromSum}, which couldn't be worked out`);
      o.amount = value;
    }
    return o;
  };
  return fill(sum) as T;
}

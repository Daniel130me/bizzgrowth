// The owner's typed monthly totals, written out for the AI with every change
// worked out in code — the model never does this maths, and each change shows
// the figures it came from, so the owner can check it. Client- and server-safe.

export interface MonthTotals {
  label: string;
  revenue?: number;
  spend?: number;
  enquiries?: number;
  customers?: number;
  orders?: number;
  traffic?: number;
}

/** Just the totals (no screen ids), so a request carries only what the AI reads. */
export function monthTotalsOnly(m: MonthTotals): MonthTotals {
  const out: MonthTotals = { label: m.label };
  for (const k of ["revenue", "spend", "enquiries", "customers", "orders", "traffic"] as const) {
    const v = m[k];
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

/** A year is enough to see a trend and a season; older months add length, not insight. */
export const MAX_PROMPT_MONTHS = 12;

const MONTH_INDEX: Record<string, number> = Object.fromEntries(
  ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].map((m, i) => [m, i]),
);

/** "September 2026" → a number that sorts months in order; unknown labels sort first, in their given order. */
function monthKey(label: string): number {
  const m = label.trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
  const i = m ? MONTH_INDEX[m[1].toLowerCase()] : undefined;
  return m && i !== undefined ? Number(m[2]) * 12 + i : -1;
}

const ok = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;

/** Oldest first, one entry per month (a later duplicate replaces an earlier one), at most the last 12. */
export function orderedMonths(months: MonthTotals[] | null | undefined): MonthTotals[] {
  const byLabel = new Map<string, MonthTotals>();
  for (const m of months ?? []) if (m && typeof m.label === "string" && m.label.trim()) byLabel.set(m.label.trim(), { ...m, label: m.label.trim() });
  return [...byLabel.values()]
    .map((m, i) => ({ m, i }))
    .sort((a, b) => monthKey(a.m.label) - monthKey(b.m.label) || a.i - b.i)
    .map(({ m }) => m)
    .slice(-MAX_PROMPT_MONTHS);
}

function money(n: number, cur: string): string {
  return `${cur}${Math.round(n).toLocaleString("en-US")}`;
}
function count(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}
function pctChange(from: number, to: number): number | null {
  return from > 0 ? Math.round(((to - from) / from) * 100) : null;
}
function direction(p: number): string {
  return p === 0 ? "about the same" : p > 0 ? `up ${p}%` : `down ${Math.abs(p)}%`;
}

/** Buyers are orders for a business that counts orders, otherwise paying customers. */
function buyerWord(months: MonthTotals[]): { key: "orders" | "customers"; word: string } {
  return months.some((m) => ok(m.orders)) ? { key: "orders", word: "orders" } : { key: "customers", word: "paying customers" };
}

interface Metric {
  key: keyof MonthTotals;
  word: string;
  fmt: (n: number) => string;
}

function metricsFor(months: MonthTotals[], cur: string): Metric[] {
  const buyers = buyerWord(months);
  return [
    { key: "revenue", word: "money in", fmt: (n) => money(n, cur) },
    { key: buyers.key, word: buyers.word, fmt: count },
    { key: "enquiries", word: "people who asked", fmt: count },
    { key: "spend", word: "marketing spend", fmt: (n) => money(n, cur) },
    { key: "traffic", word: "visitors", fmt: count },
  ];
}

/** "From June 2026 to November 2026: money in up 17% (₦4,100,000 → ₦4,800,000)." — first and last months that have it. */
function spanLine(months: MonthTotals[], metric: Metric): { line: string; pct: number } | null {
  const have = months.filter((m) => ok(m[metric.key]));
  if (have.length < 2) return null;
  const a = have[0];
  const b = have[have.length - 1];
  const from = a[metric.key] as number;
  const to = b[metric.key] as number;
  const p = pctChange(from, to);
  if (p === null) return null;
  return { line: `${metric.word} ${direction(p)} (${a.label}: ${metric.fmt(from)} → ${b.label}: ${metric.fmt(to)})`, pct: p };
}

/**
 * The owner's monthly totals for a prompt: each month as they typed it, then what
 * changed — worked out here, with the figures each change came from. Empty when
 * there is nothing typed. Nothing is worked out from a single month.
 */
export function monthsLinesForPrompt(input: MonthTotals[] | null | undefined, cur: string): string[] {
  const months = orderedMonths(input);
  if (!months.length) return [];
  const buyers = buyerWord(months);
  const metrics = metricsFor(months, cur);

  const lines: string[] = ["OWNER-ENTERED MONTHLY TOTALS (their own numbers, oldest first; a blank means they left it out):"];
  for (const m of months) {
    const bits = metrics.filter((x) => ok(m[x.key])).map((x) => (x.key === "revenue" || x.key === "spend" ? `${x.word} ${x.fmt(m[x.key] as number)}` : `${x.fmt(m[x.key] as number)} ${x.word}`));
    if (bits.length) lines.push(`- ${m.label}: ${bits.join("; ")}`);
  }
  if (months.length < 2) return lines;

  const worked: string[] = [];
  const spans = new Map<string, number>();
  for (const metric of metrics) {
    const s = spanLine(months, metric);
    if (!s) continue;
    spans.set(String(metric.key), s.pct);
    worked.push(`Whole period: ${s.line}.`);
  }
  // The last three months on their own, when there is an earlier stretch to set them against.
  if (months.length >= 4) {
    const recent = months.slice(-3);
    for (const metric of metrics) {
      const s = spanLine(recent, metric);
      if (s) worked.push(`Last 3 months: ${s.line}.`);
    }
  }

  // Money in per buyer, first and last month that have both.
  const perBuyer = months.filter((m) => ok(m.revenue) && ok(m[buyers.key]) && (m[buyers.key] as number) > 0);
  if (perBuyer.length >= 2) {
    const a = perBuyer[0];
    const b = perBuyer[perBuyer.length - 1];
    const va = (a.revenue as number) / (a[buyers.key] as number);
    const vb = (b.revenue as number) / (b[buyers.key] as number);
    const p = pctChange(va, vb);
    const unit = buyers.key === "orders" ? "order" : "paying customer";
    if (p !== null) worked.push(`Money in per ${unit}: ${money(va, cur)} in ${a.label}, ${money(vb, cur)} in ${b.label} (${direction(p)}).`);
    // Which part of the growth came from more buyers, and which from more per buyer — arithmetic, not a guess at why.
    const revP = spans.get("revenue");
    const buyP = spans.get(buyers.key);
    if (p !== null && revP !== undefined && buyP !== undefined && revP > 0 && p > buyP) {
      worked.push(`Most of the rise in money in came from more money per ${unit} (${direction(p)}) rather than more ${buyers.word} (${direction(buyP)}). The totals alone can't say why (prices, what was bought, discounts) — ask.`);
    }
  }

  // Of the people who asked, how many bought — only where buyers can't outnumber the people who asked.
  const share = months.filter((m) => ok(m.enquiries) && (m.enquiries as number) > 0 && ok(m[buyers.key]) && (m[buyers.key] as number) <= (m.enquiries as number));
  if (share.length >= 2) {
    const a = share[0];
    const b = share[share.length - 1];
    const sa = Math.round(((a[buyers.key] as number) / (a.enquiries as number)) * 100);
    const sb = Math.round(((b[buyers.key] as number) / (b.enquiries as number)) * 100);
    worked.push(
      `Share of people who asked and then bought: ${sa}% in ${a.label} (${count(a[buyers.key] as number)} of ${count(a.enquiries as number)}), ${sb}% in ${b.label} (${count(b[buyers.key] as number)} of ${count(b.enquiries as number)}).`,
    );
  }

  if (worked.length) {
    lines.push("", "WORKED OUT IN CODE FROM THOSE TOTALS (quote these exactly; do no other maths on the monthly totals):", ...worked.map((w) => `- ${w}`));
  }
  return lines;
}

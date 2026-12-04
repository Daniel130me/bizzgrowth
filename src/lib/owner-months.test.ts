import { describe, expect, test } from "bun:test";
import { MAX_PROMPT_MONTHS, monthsLinesForPrompt, orderedMonths, type MonthTotals } from "./owner-months";

// A product seller whose money in rose mostly because each order got bigger.
const seller: MonthTotals[] = [
  { label: "March 2026", revenue: 2_000_000, orders: 200, enquiries: 500, spend: 100_000 },
  { label: "April 2026", revenue: 2_100_000, orders: 205, enquiries: 540, spend: 100_000 },
  { label: "May 2026", revenue: 2_300_000, orders: 208, enquiries: 600, spend: 150_000 },
  { label: "June 2026", revenue: 2_400_000, orders: 210, enquiries: 650, spend: 150_000 },
];

describe("monthsLinesForPrompt", () => {
  const lines = monthsLinesForPrompt(seller, "KSh");

  test("every month as typed, with spend and orders kept", () => {
    expect(lines[1]).toBe("- March 2026: money in KSh2,000,000; 200 orders; 500 people who asked; marketing spend KSh100,000");
  });
  test("changes over the whole period, with the figures they came from", () => {
    expect(lines).toContain("- Whole period: money in up 20% (March 2026: KSh2,000,000 → June 2026: KSh2,400,000).");
    expect(lines).toContain("- Whole period: orders up 5% (March 2026: 200 → June 2026: 210).");
    expect(lines).toContain("- Whole period: marketing spend up 50% (March 2026: KSh100,000 → June 2026: KSh150,000).");
  });
  test("the last three months on their own", () => {
    expect(lines).toContain("- Last 3 months: orders up 2% (April 2026: 205 → June 2026: 210).");
  });
  test("money per order, and where the growth came from — without guessing why", () => {
    expect(lines).toContain("- Money in per order: KSh10,000 in March 2026, KSh11,429 in June 2026 (up 14%).");
    expect(lines.some((l) => l.includes("Most of the rise in money in came from more money per order (up 14%) rather than more orders (up 5%)"))).toBe(true);
  });
  test("share of askers who bought", () => {
    expect(lines).toContain("- Share of people who asked and then bought: 40% in March 2026 (200 of 500), 32% in June 2026 (210 of 650).");
  });
});

describe("edge cases", () => {
  test("nothing typed, nothing written", () => {
    expect(monthsLinesForPrompt([], "₦")).toEqual([]);
    expect(monthsLinesForPrompt(undefined, "₦")).toEqual([]);
  });
  test("one month: shown, but no changes worked out", () => {
    const l = monthsLinesForPrompt([{ label: "May 2026", revenue: 500_000 }], "₦");
    expect(l).toHaveLength(2);
    expect(l.join("\n")).not.toContain("WORKED OUT");
  });
  test("a field typed in only some months is compared between the months that have it", () => {
    const l = monthsLinesForPrompt(
      [
        { label: "January 2026", revenue: 100_000 },
        { label: "February 2026", revenue: 120_000, customers: 10 },
        { label: "March 2026", revenue: 150_000, customers: 12 },
      ],
      "GH₵",
    );
    expect(l).toContain("- Whole period: paying customers up 20% (February 2026: 10 → March 2026: 12).");
    expect(l.join("\n")).not.toContain("Last 3 months"); // not enough months to set the last three against
  });
  test("a zero start month gives no percentage", () => {
    const l = monthsLinesForPrompt([{ label: "January 2026", spend: 0 }, { label: "February 2026", spend: 50_000 }], "₦");
    expect(l.join("\n")).not.toContain("marketing spend up");
  });
  test("more buyers than people who asked (a shop with walk-ins): no share is worked out", () => {
    const l = monthsLinesForPrompt([{ label: "January 2026", customers: 90, enquiries: 20 }, { label: "February 2026", customers: 95, enquiries: 25 }], "₦");
    expect(l.join("\n")).not.toContain("Share of people");
  });
  test("months come in order, duplicates replaced, at most a year", () => {
    const many: MonthTotals[] = [];
    for (let y = 2024; y <= 2025; y++) for (const m of ["January", "June", "December"]) many.push({ label: `${m} ${y}`, revenue: 1 });
    many.push({ label: "June 2025", revenue: 2 });
    const o = orderedMonths([{ label: "March 2026", revenue: 5 }, ...many]);
    expect(o[o.length - 1].label).toBe("March 2026");
    expect(o.find((m) => m.label === "June 2025")?.revenue).toBe(2);
    expect(o.length).toBeLessThanOrEqual(MAX_PROMPT_MONTHS);
    expect(o.map((m) => m.label).slice(0, 2)).toEqual(["January 2024", "June 2024"]);
  });
});

// The calculators: exact sums, inputs only from the owner's own figures.
import { describe, expect, test } from "bun:test";
import { runSums, SumRequestShape, type SumRequest } from "./calculators";
import { calculatorResultsBlock, CORRECTION_RE, droppedSumsNote, readSums, requestedSums, resultsUsable, workingsOf } from "./calculator-turn";
import { moneyLinesForPrompt } from "./checkup-money";
import { collectAllowedNumbers } from "./grounding";

const owner = collectAllowedNumbers(
  "Two more cleaners would cost KSh 36,000 a month. One contract brings in KSh 45,000 a month. Cash in the bank: KSh 120,000. Wages 80,000 a month, money in 50,000 a month. The lender wants 5% a month on 590,000. We raise prices by 10%.",
);
const run = (r: SumRequest) => runSums([r], owner, "KSh")[0];

describe("calculators", () => {
  test("sales to cover a cost", () => {
    const r = run({ calc: "sales_to_cover", cost: { label: "Two cleaners", amount: 36000, per: "month" }, perSale: { label: "One contract", amount: 45000, per: "month" }, perSaleIs: "profit" });
    expect(r.status).toBe("done");
    if (r.status === "done") expect(r.working).toContain("1 of them cover it");
  });

  test("loan cost: monthly interest and the yearly figures", () => {
    const r = run({ calc: "loan_cost", amount: { label: "Loan", amount: 590000, per: null }, rate: 5, ratePer: "month", months: 3 });
    expect(r.status).toBe("done");
    if (r.status === "done") {
      expect(r.working).toContain("KSh 29,500 a month");
      expect(r.working).toContain("KSh 88,500 over 3 months");
      expect(r.working).toContain("60% a year");
      expect(r.working).toContain("79.6% a year");
    }
  });

  test("cash runway in weeks when short", () => {
    const r = run({ calc: "cash_runway", cash: { label: "Cash", amount: 120000 }, spend: { label: "Wages", amount: 80000, per: "month" }, income: { label: "Money in", amount: 50000, per: "month" } });
    expect(r.status === "done" && r.working).toContain("lasts about 4 months");
  });

  test("percent change from the owner's own percentage", () => {
    const r = run({ calc: "percent_change", base: { label: "Money in", amount: 50000, per: "month" }, percent: 10 });
    expect(r.status === "done" && r.working).toContain("KSh 55,000 a month");
  });

  test("an invented figure is refused", () => {
    const r = run({ calc: "sales_to_cover", cost: { label: "Two cleaners", amount: 36000, per: "month" }, perSale: { label: "One contract", amount: 25000, per: "month" }, perSaleIs: "profit" });
    expect(r.status).toBe("refused");
  });

  test("a missing figure becomes a question to ask", () => {
    const r = run({ calc: "sales_to_cover", cost: { label: "Two cleaners", amount: 36000, per: "month" }, perSale: { label: "what one contract earns after wages", amount: null, per: "month" }, perSaleIs: "profit" });
    expect(r).toEqual({ calc: "sales_to_cover", status: "missing", missing: ["what one contract earns after wages"] });
  });

  test("one-off and monthly amounts are never mixed", () => {
    const r = run({ calc: "add_up", items: [{ label: "Cash", amount: 120000 }, { label: "Wages", amount: 80000, per: "month" }] });
    expect(r.status).toBe("refused");
  });

  test("a price, not a profit, carries a caveat", () => {
    const r = run({ calc: "sales_to_cover", cost: { label: "Two cleaners", amount: 36000, per: "month" }, perSale: { label: "One contract", amount: 45000, per: "month" }, perSaleIs: "price" });
    expect(r.status === "done" && r.working).toContain("before its own costs");
  });

  test("a later sum may use an earlier result", () => {
    const [a, b] = runSums(
      [
        { calc: "add_up", items: [{ label: "Wages", amount: 80000, per: "month" }, { label: "Two cleaners", amount: 36000, per: "month" }] },
        { calc: "sales_to_cover", cost: { label: "All wages", amount: 116000, per: "month" }, perSale: { label: "One contract", amount: 45000, per: "month" }, perSaleIs: "profit" },
      ],
      owner,
      "KSh",
    );
    expect(a.status).toBe("done");
    expect(b.status === "done" && b.working).toContain("3 of them cover it");
  });

  test("a sum no calculator does is recorded, not guessed", () => {
    expect(run({ calc: "none", need: "how much VAT I owe" })).toEqual({ calc: "none", status: "no-calculator", need: "how much VAT I owe" });
  });

  test("the request shape is checked", () => {
    expect(SumRequestShape.safeParse({ calc: "loan_cost", amount: { label: "x", amount: 1 }, rate: 5 }).success).toBe(false);
  });
});

describe("the checks on what goes in", () => {
  test("a label carrying a figure the owner never gave is refused", () => {
    const r = run({ calc: "sales_to_cover", cost: { label: "Wages of 52,000 for the new cleaners", amount: 36000, per: "month" }, perSale: { label: "One contract", amount: 45000, per: "month" }, perSaleIs: "profit" });
    expect(r.status).toBe("refused");
  });

  test("a rate above 100% a month is refused", () => {
    const allowed = collectAllowedNumbers("The lender wants 150% a month on 590,000.");
    const [r] = runSums([{ calc: "loan_cost", amount: { label: "Loan", amount: 590000 }, rate: 150, ratePer: "month" }], allowed, "KSh");
    expect(r.status).toBe("refused");
  });

  test("a daily figure needs the days open", () => {
    const allowed = collectAllowedNumbers("We take 5,000 a day. Rent is 40,000 a month.");
    const [r] = runSums([{ calc: "add_up", items: [{ label: "Sales", amount: 5000, per: "day" }, { label: "Rent", amount: 40000, per: "month" }] }], allowed, "KSh");
    expect(r).toEqual({ calc: "add_up", status: "missing", missing: ["how many days a month the business is open"] });
  });
});

describe("how a feature uses the calculators", () => {
  test("only well-formed sums are read from an answer", () => {
    const sums = requestedSums({ sums: [{ calc: "none", need: "VAT" }, { calc: "loan_cost" }, "junk"] });
    expect(sums).toEqual([{ calc: "none", need: "VAT" }]);
    expect(requestedSums({ grounded: ["x"] })).toEqual([]);
  });

  test("figures written the way a person would are read as the plain value", () => {
    const { sums, dropped } = readSums({
      sums: [
        { calc: "percent_change", base: { label: "Hotel contract", amount: "KSh 180,000", per: "monthly" }, percent: "15%" },
        { calc: "add_up", items: [{ label: "Bank contract", amount: "590,000", per: "per month" }, { label: "Hotel after the rise", fromSum: "1", per: "a month" }] },
      ],
    });
    expect(dropped).toEqual([]);
    expect(sums[0]).toMatchObject({ base: { amount: 180000, per: "month" }, percent: 15 });
    expect(sums[1]).toMatchObject({ items: [{ amount: 590000, per: "month" }, { fromSum: 1, per: "month" }] });
    const [rise, total] = runSums(sums, collectAllowedNumbers("Bank contract KSh 590,000 a month. Hotel contract KSh 180,000 a month. What if the hotel went up 15%?"), "KSh");
    expect(rise.status === "done" && rise.values[0]).toBe(207000);
    expect(total.status === "done" && total.values[0]).toBe(797000);
  });

  test("a sum that can't be read is reported, never guessed", () => {
    const { sums, dropped } = readSums({
      sums: [
        { calc: "add_up", items: [{ label: "Sales", amount: "1.5 million", per: "month" }] },
        { calc: "add_up", items: [{ label: "Sales", amount: ".5", per: "constructor" }] },
        { calc: "percentage", base: { label: "Hotel", amount: 180000 } },
      ],
    });
    expect(sums).toEqual([]);
    expect(dropped).toHaveLength(3);
    expect(dropped[2]).toStartWith("percentage (");
    expect(droppedSumsNote(dropped)).toContain("DID NOT FIT THE FORMAT");
  });

  test("a long label is shortened, not refused", () => {
    const { sums } = readSums({ sums: [{ calc: "add_up", items: [{ label: "x".repeat(120), amount: 5, per: "month" }] }] });
    expect(sums).toHaveLength(1);
    expect(sums[0].calc === "add_up" && sums[0].items[0].label).toHaveLength(80);
  });

  test("the results block gives figures, asks for what's missing, and says what can't be done", () => {
    const results = runSums(
      [
        { calc: "loan_cost", amount: { label: "Loan", amount: 590000 }, rate: 5, ratePer: "month" },
        { calc: "sales_to_cover", cost: { label: "Two cleaners", amount: 36000, per: "month" }, perSale: { label: "what one contract earns after wages", amount: null, per: "month" }, perSaleIs: "profit" },
        { calc: "none", need: "VAT owed" },
      ],
      owner,
      "KSh",
    );
    expect(resultsUsable(results)).toBe(true);
    const block = calculatorResultsBlock(results);
    expect(block).toContain("CALCULATOR RESULTS");
    expect(block).toContain("KSh 29,500 a month");
    expect(block).toContain("FIGURES STILL NEEDED: what one contract earns after wages");
    expect(block).toContain("NO CALCULATOR FOR: VAT owed");
    expect(workingsOf(results)).toHaveLength(1);
    // The working's own figures are allowed in the final answer.
    expect(collectAllowedNumbers(block).values).toContain(29500);
  });

  test("nothing usable when every sum was refused", () => {
    expect(resultsUsable(runSums([{ calc: "none", need: "VAT" }], owner, "KSh"))).toBe(false);
  });

  test("an owner correcting a figure is recognised", () => {
    expect(CORRECTION_RE.test("No, a contract is 25,000 not 45,000")).toBe(true);
    expect(CORRECTION_RE.test("Actually wages are 90,000")).toBe(true);
    expect(CORRECTION_RE.test("How do I chase the estate client?")).toBe(false);
  });
});

describe("calculator figures in every feature's money lines", () => {
  test("how long the cash lasts at the monthly loss, and what borrowing would cost", () => {
    const lines = moneyLinesForPrompt(
      {
        due: [],
        cashNow: "₦120,000",
        moneyIn: { amount: "₦50,000", per: "month" },
        costs: [{ what: "Wages", amount: "₦80,000", per: "month" }],
        coverPlan: "borrow 590,000 from a lender at 5% a month",
      },
      "₦",
    );
    expect(lines).toContain("At that rate the cash they have now (₦120k) lasts about 4 months, before any of the payments above.");
    expect(lines.some((l) => l.includes("On ₦590,000, 5% a month costs ₦29,500 a month."))).toBe(true);
  });

  test("no runway line when the business isn't losing money", () => {
    const lines = moneyLinesForPrompt({ due: [], cashNow: "₦120,000", moneyIn: { amount: "₦90,000", per: "month" }, costs: [{ what: "Wages", amount: "₦80,000", per: "month" }] }, "₦");
    expect(lines.some((l) => l.includes("lasts"))).toBe(false);
  });
});

describe("one sum using another's result", () => {
  const ctxText = collectAllowedNumbers("Bank contract KSh 590,000 a month, hotel contract KSh 180,000 a month. Two more cleaners at KSh 18,000 each a month. A contract brings in KSh 45,000 a month. Raise both by 10%.");

  test("a total, then a 10% rise on it", () => {
    const [a, b] = runSums(
      [
        { calc: "add_up", items: [{ label: "Bank contract", amount: 590000, per: "month" }, { label: "Hotel contract", amount: 180000, per: "month" }] },
        { calc: "percent_change", base: { label: "Both contracts", fromSum: 1, per: "month" }, percent: 10 },
      ],
      ctxText,
      "KSh",
    );
    expect(a.status === "done" && a.working).toContain("KSh 770,000 a month");
    expect(b.status === "done" && b.working).toContain("KSh 847,000 a month");
  });

  test("two wages added up, then the contracts that cover them", () => {
    const [, b] = runSums(
      [
        { calc: "add_up", items: [{ label: "Cleaner", amount: 18000, per: "month" }, { label: "Cleaner", amount: 18000, per: "month" }] },
        { calc: "sales_to_cover", cost: { label: "Two cleaners' wages", fromSum: 1, per: "month" }, perSale: { label: "One contract", amount: 45000, per: "month" }, perSaleIs: "price" },
      ],
      ctxText,
      "KSh",
    );
    expect(b.status === "done" && b.working).toContain("Two cleaners' wages: KSh 36,000 a month");
    expect(b.status === "done" && b.working).toContain("1 of them cover it");
  });

  test("using a sum that failed, or one not yet worked out, is refused", () => {
    const [a, b] = runSums(
      [
        { calc: "add_up", items: [{ label: "Made up", amount: 999999, per: "month" }] },
        { calc: "percent_change", base: { label: "That total", fromSum: 1, per: "month" }, percent: 10 },
      ],
      ctxText,
      "KSh",
    );
    expect(a.status).toBe("refused");
    expect(b.status).toBe("refused");
    const [c] = runSums([{ calc: "percent_change", base: { label: "Later total", fromSum: 2, per: "month" }, percent: 10 }], ctxText, "KSh");
    expect(c.status).toBe("refused");
  });
});

describe("sums listed in any order", () => {
  test("a sum that uses a later-listed one runs after it", () => {
    const allowedHere = collectAllowedNumbers("Bank contract KSh 590,000 a month, hotel contract KSh 180,000 a month. Raise only the hotel by 15%.");
    const [total, rise] = runSums(
      [
        { calc: "add_up", items: [{ label: "Bank contract", amount: 590000, per: "month" }, { label: "Hotel after the rise", fromSum: 2, per: "month" }] },
        { calc: "percent_change", base: { label: "Hotel contract", amount: 180000, per: "month" }, percent: 15 },
      ],
      allowedHere,
      "KSh",
    );
    expect(rise.status === "done" && rise.working).toContain("KSh 207,000 a month");
    expect(total.status === "done" && total.working).toContain("= KSh 797,000 a month");
  });

  test("a sum that uses itself, or two that use each other, are refused", () => {
    const allowedHere = collectAllowedNumbers("Rent 40,000 a month.");
    const [a, b] = runSums(
      [
        { calc: "add_up", items: [{ label: "Rent", amount: 40000, per: "month" }, { label: "The other", fromSum: 2, per: "month" }] },
        { calc: "add_up", items: [{ label: "Rent", amount: 40000, per: "month" }, { label: "The first", fromSum: 1, per: "month" }] },
      ],
      allowedHere,
      "KSh",
    );
    expect(a.status).toBe("refused");
    expect(b.status).toBe("refused");
  });
});

// Regression tests for what tough case t02 (a Nairobi cleaning company, 2026-12-01) exposed:
// a checkup that never asked about money, contract values read as one-off jobs, "KSh KSh"
// amounts, a rate whose cost was never worked out, and check-ins that ignored new trouble.
import { describe, expect, test } from "bun:test";
import {
  checkupCoverage,
  depthSlotsFor,
  HEALTH_SLOTS,
  inMoneyTrouble,
  improveHelps,
  requiredSlotsFor,
  servesBusinesses,
  type BusinessFacts,
} from "./checkup";
import { amountInFull, computeStake, recurringPeriod } from "./checkup-math";
import { rateCost, rateCostLines } from "./rate-math";
import { acknowledge, NEWS_RE } from "./coach";
import { availabilityText } from "../components/screens/market/parts";

const baseFacts = (over: Partial<BusinessFacts> = {}): BusinessFacts => ({
  businessType: "service",
  whatTheySell: "Office cleaning",
  primaryGoal: "More clients",
  customers: "Offices, a bank and a hotel",
  channels: ["Referrals"],
  journey: ["Hears about you", "Asks", "Gets a price", "Pays"],
  trends: { enquiries: "Don't know", customers: "Don't know", revenue: "Don't know" },
  recentChanges: [],
  facts: [],
  confidence: 60,
  ...over,
});

describe("every checkup asks the money basics", () => {
  test("money in and out, and anything owed, are required even when the owner only asked for growth", () => {
    const required = requiredSlotsFor({});
    for (const slot of HEALTH_SLOTS) expect(required).toContain(slot);
  });

  test("businesses that serve other businesses are asked how and when they get paid, first", () => {
    expect(servesBusinesses({ targetMarket: "Offices, a bank and a hotel" })).toBe(true);
    expect(servesBusinesses({ targetMarket: "People in my area" })).toBe(false);
    const depth = depthSlotsFor({ bottleneck: "Not enough clients", closeRate: undefined, targetMarket: "Offices and a bank" });
    expect(depth[0]).toBe("gettingPaid");
    expect(depth).toContain("pricesChanged");
  });

  test("every owner is asked when prices last changed", () => {
    expect(depthSlotsFor({ bottleneck: "People ask but don't buy", closeRate: undefined })).toContain("pricesChanged");
  });
});

describe("money basics are not money trouble", () => {
  test("an owner with only the money basics keeps Improve and the growth questions", () => {
    const facts = baseFacts({ money: { trouble: false, due: [], costs: [] } });
    expect(inMoneyTrouble(facts)).toBe(false);
    expect(improveHelps(facts, { focusStage: "found" })).toBe(true);
  });

  test("older checkups with a money picture are still read as money trouble", () => {
    expect(inMoneyTrouble(baseFacts({ money: { due: [{ what: "Rent" }], costs: [] } }))).toBe(true);
  });
});

describe("checkup coverage is earned, never a set 100%", () => {
  test("a checkup that skipped money is not complete", () => {
    const c = checkupCoverage(
      baseFacts({ bottleneck: "Need more clients", ownerTheory: "People don't know us", closeRate: "3 out of 10", monthlyEnquiries: "5 a month", jobValue: "KSh 90,000 – 590,000 a month", followUp: "Same day" }),
    );
    expect(c.known).toBe(c.total - 2);
    expect(c.percent).toBeLessThan(100);
  });
});

describe("amounts in shillings are written once", () => {
  test("KSh and KES before a number are the sign, not an extra word", () => {
    expect(amountInFull("KSh 590,000 a month", "KSh")).toBe("KSh590,000 a month");
    expect(amountInFull("Kshs 90,000", "KSh")).toBe("KSh90,000");
    expect(amountInFull("KES 590,000, hotel 180k", "KSh")).toBe("KSh590,000, hotel KSh180,000");
  });

  test("a comma after an amount is kept", () => {
    expect(amountInFull("offices pay 120,000, and 90,000.", "KSh")).toBe("offices pay KSh120,000, and KSh90,000.");
  });

  test("an amount in another currency keeps its own sign", () => {
    expect(amountInFull("500 dollars", "₦")).toBe("$500");
  });
});

describe("contract values are said with their period, as sales", () => {
  test("monthly contracts are recognised", () => {
    expect(recurringPeriod("KSh 90,000 – 590,000 a month")).toBe("a month");
    expect(recurringPeriod("₦200k per job")).toBeNull();
  });

  test("what a new client brings is sales a month before costs, never 'worth' as if it were profit", () => {
    const stake = computeStake({ closeRate: "1 out of 4", jobValue: "KSh 90,000 – 590,000 a month" }, "KSh", "found");
    expect(stake?.working.join(" ")).toContain("a month in sales, before your costs");
    expect(stake?.label).not.toContain("worth");
  });
});

describe("the cost of a rate is worked out in code", () => {
  test("5% a month on 590,000", () => {
    const c = rateCost("5% every month for invoice financing on the KSh 590,000 bank contract");
    expect(c?.simpleYearly).toBe(60);
    expect(c?.compoundYearly).toBe(79.6);
    expect(c?.costs).toEqual([{ amount: 590000, cost: 29500 }]);
    expect(rateCostLines("Is 5% a month cheap?", "KSh")[0]).toContain("60% a year");
  });

  test("no rate, no lines", () => {
    expect(rateCostLines("Should I spend 150k on ads?", "KSh")).toEqual([]);
  });
});

describe("check-ins answer new trouble instead of asking routine questions", () => {
  test("late wages and staff leaving are news", () => {
    expect(NEWS_RE.test("paid wages late again and another cleaner quit")).toBe(true);
    expect(NEWS_RE.test("I changed my prices")).toBe(false);
    expect(acknowledge("changes", "paid wages late again and another cleaner quit")).not.toMatch(/good to know/i);
  });
});

describe("specialist availability", () => {
  test("a start date already past is not shown as a date", () => {
    const today = new Date(2026, 11, 2);
    expect(availabilityText("From Monday 20 Oct", today)).toBe("Ask about availability");
    expect(availabilityText("From Monday 14 Dec", today)).toBe("From Monday 14 Dec");
    expect(availabilityText("Available now", today)).toBe("Available now");
  });
});

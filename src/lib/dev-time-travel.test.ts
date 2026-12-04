import { describe, expect, mock, test } from "bun:test";

// The key filter lives with the workspace sync, which needs the browser store; only the filter is used here.
mock.module("./workspace-sync", () => ({ isSyncedKey: (k: string) => k.startsWith("bizzgrowth-") }));
const { shiftIsoDates, timeTravelDays } = await import("./dev-time-travel");

describe("shiftIsoDates", () => {
  test("timestamps and plain dates move back; everything else stays", () => {
    const saved = {
      acceptedAt: "2026-12-04T09:30:00.000Z",
      date: "2026-12-04",
      period: "November 2026",
      month: "2026-11",
      note: "paid on 2026-12-01 as agreed",
      count: 3,
      list: [{ at: "2026-12-04T09:30:00Z" }, null, true],
    };
    expect(shiftIsoDates(saved, 7)).toEqual({
      acceptedAt: "2026-11-27T09:30:00.000Z",
      date: "2026-11-27",
      period: "November 2026",
      month: "2026-11",
      note: "paid on 2026-12-01 as agreed",
      count: 3,
      list: [{ at: "2026-11-27T09:30:00.000Z" }, null, true],
    });
  });
  test("across a month and a year end", () => {
    expect(shiftIsoDates("2027-01-03", 7)).toBe("2026-12-27");
  });
});

describe("timeTravelDays", () => {
  test("only in development, only a sensible number of days", () => {
    expect(timeTravelDays("?evalTimeTravel=7", "development")).toBe(7);
    expect(timeTravelDays("?evalTimeTravel=7", "production")).toBeNull();
    expect(timeTravelDays("?evalTimeTravel=0", "development")).toBeNull();
    expect(timeTravelDays("?evalTimeTravel=-3", "development")).toBeNull();
    expect(timeTravelDays("?evalTimeTravel=abc", "development")).toBeNull();
    expect(timeTravelDays("?other=1", "development")).toBeNull();
  });
});

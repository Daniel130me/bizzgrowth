// Regression tests for the second round of t02 fixes (2026-12-02): the check-in chat that
// now listens and remembers, trouble-driven checkup questions, and the number checker's
// handling of shillings and of shares written in words.
import { describe, expect, test } from "bun:test";
import { checkupCoverage, depthSlotsFor, paysLateOrConcentrated, troubleSlots, type BusinessFacts } from "./checkup";
import { keepThread, NEWS_RE, nextCheckInQuestion, type CheckInAnswer, type NextStep } from "./coach";
import { checkinTurnPrompt, cleanCheckinTurn, NOT_SURE_RE } from "./checkin-turn";
import { checkinWords } from "./ai-context";
import { collectAllowedNumbers, ungroundedNumbers } from "./grounding";
import type { CoachState } from "./store";

const step: NextStep = {
  kind: "recommendation",
  title: "Track every missed clean and complaint by site",
  why: "To see where service slips",
  how: ["Write each one down"],
  measure: "Missed cleans each week",
  days: 14,
} as NextStep;

describe("the checkup digs where the answers hurt", () => {
  test("staff leaving opens what is behind it; slow payers open the cash question", () => {
    expect(troubleSlots({ capacity: "No — 6 of my 14 cleaners left in three months" })).toEqual(["deliveryTrouble"]);
    expect(troubleSlots({ gettingPaid: "The bank takes 75 to 90 days to pay" })).toEqual(["cashNow"]);
    expect(troubleSlots({ capacity: "Yes, easily", gettingPaid: "Most pay on time" })).toEqual([]);
  });

  test("those questions come before the usual follow-ups", () => {
    const depth = depthSlotsFor({ bottleneck: "Need more clients", closeRate: undefined, capacity: "Cleaners keep quitting" });
    expect(depth[0]).toBe("deliveryTrouble");
  });

  test("on time is not late, unless they say otherwise", () => {
    expect(paysLateOrConcentrated("They pay on time")).toBe(false);
    expect(paysLateOrConcentrated("Most pay on time but the bank takes months")).toBe(true);
    expect(paysLateOrConcentrated("One client is most of my money")).toBe(true);
  });
});

describe("the data centre names what is still missing", () => {
  test("missing answers are listed in plain words", () => {
    const facts = { whatTheySell: "Cleaning", customers: "Offices", channels: ["Referrals"], journey: [], trends: { enquiries: "Don't know", customers: "Don't know", revenue: "Don't know" }, recentChanges: [], facts: [], businessType: "service", primaryGoal: "Grow", confidence: 60 } as BusinessFacts;
    const c = checkupCoverage(facts);
    expect(c.missing).toContain("Money in and out in a normal month");
    expect(c.missing).toContain("Anything the business owes");
    expect(c.missing).not.toContain("What you sell");
  });
});

describe("check-ins stop routine questions after news", () => {
  test("money news in their own words", () => {
    expect(NEWS_RE.test("bank still hasnt paid us and wages are due friday")).toBe(true);
    expect(NEWS_RE.test("the bank paid us yesterday")).toBe(false);
  });

  test("an answer Nellovia marked urgent ends the routine questions", () => {
    const answers: CheckInAnswer[] = [
      { id: "tried", question: "Did you try it?", answer: "Yes" },
      { id: "count", question: "How many?", answer: "3 to 5" },
      { id: "changes", question: "Anything else change?", answer: "the landlord came round", urgent: true },
    ];
    expect(nextCheckInQuestion({ step, kind: "end", facts: null, lastDraft: null, answers })).toBeNull();
  });
});

describe("the check-in reply listens", () => {
  const base = { workspaceName: "CleanPro", currency: "KES", step, kind: "mid" as const, day: 3, followUpsLeft: 2 };

  test("'not sure' is accepted, never pressed on", () => {
    expect(NOT_SURE_RE.test("no i cant right now")).toBe(true);
    expect(NOT_SURE_RE.test("they left because of missed cleans")).toBe(false);
    const ctx = checkinTurnPrompt({ ...base, answers: [{ id: "fact:closeRate", question: "How many pay?", answer: "not sure", typed: true }] });
    expect(ctx?.followUpsLeft).toBe(0);
  });

  test("news already answered is named, so it isn't repeated", () => {
    const ctx = checkinTurnPrompt({
      ...base,
      answers: [
        { id: "tried", question: "Did you try it?", answer: "bank hasn't paid, wages due", typed: true, urgent: true },
        { id: "count", question: "How many?", answer: "3 to 5" },
      ],
    });
    expect(ctx?.prompt).toContain("NEWS YOU ALREADY ANSWERED");
  });

  test("a reply with a figure they never gave loses that sentence; a follow-up needs follow-ups left", () => {
    const ctx = checkinTurnPrompt({ ...base, answers: [{ id: "tried", question: "Did you try it?", answer: "some of it, 3 missed cleans", typed: true }] })!;
    const turn = cleanCheckinTurn({ reply: "Three missed cleans is a real signal. That could cost you KES 250,000 a month.", followUp: "Which sites were they at?" }, ctx);
    expect(turn?.reply).toBe("Three missed cleans is a real signal.");
    expect(turn?.followUp).toBe("Which sites were they at?");
    expect(cleanCheckinTurn({ reply: "Got it.", followUp: "Which sites?" }, { ...ctx, followUpsLeft: 0 })?.followUp).toBeNull();
  });
});

describe("check-in conversations are kept and remembered", () => {
  test("a kept conversation is plain text and never unbounded", () => {
    const long = Array.from({ length: 60 }, (_, i) => ({ role: (i % 2 ? "user" : "ai") as "user" | "ai", text: `message ${i}` }));
    const kept = keepThread(long)!;
    expect(kept.length).toBe(40);
    expect(kept[kept.length - 1].text).toBe("message 59");
  });

  test("what they typed in check-ins reaches every AI feature", () => {
    const coach = {
      prefs: {},
      learnings: [],
      steps: [
        {
          id: "s1",
          workspaceId: "user-workspace",
          step,
          checkIns: [{ id: "c1", kind: "mid", dueAt: "2026-12-01", doneAt: "2026-12-02T10:00:00Z", answers: [{ id: "changes", question: "Anything else change?", answer: "another cleaner quit", typed: true }, { id: "count", question: "How many?", answer: "3 to 5" }] }],
        },
      ],
    } as unknown as CoachState;
    const words = checkinWords(coach, "user-workspace");
    expect(words).toHaveLength(1);
    expect(words[0]).toContain("another cleaner quit");
  });
});

describe("the number checker reads shillings and shares", () => {
  const allowed = collectAllowedNumbers("The bank owes me KES 1,180,000. 6 of my 14 cleaners left. About half my money comes from the bank.");
  test("KES written onto the number is read whole", () => {
    expect(ungroundedNumbers("The bank owes you KES1,180,000.", allowed)).toEqual([]);
    expect(ungroundedNumbers("That is about KES2,513,000.", allowed)).toEqual(["KES2,513,000"]);
  });
  test("a share they never said is caught; one they said is not", () => {
    expect(ungroundedNumbers("You're running with less than half the team.", allowed)).toEqual(["less than half"]);
    expect(ungroundedNumbers("About half your money comes from the bank.", allowed)).toEqual([]);
    expect(ungroundedNumbers("Double-check the invoice.", allowed)).toEqual([]);
  });
});

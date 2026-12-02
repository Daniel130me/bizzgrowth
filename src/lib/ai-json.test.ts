// The zod-checked reader for AI answers: near-misses are read generously, real misses get a
// precise reason for the second try.
import { describe, expect, test } from "bun:test";
import { AskAnswerShape, BriefShape, CheckinTurnShape, DraftShape, InsightsShape, parseAiJson, retryNote } from "./ai-json";

describe("parseAiJson", () => {
  test("text that isn't a JSON object is refused with a reason", () => {
    expect(parseAiJson("Sorry, I can't help with that.", AskAnswerShape)).toEqual({ ok: false, problem: "it was not a single JSON object" });
    expect(parseAiJson(null, AskAnswerShape).ok).toBe(false);
    expect(parseAiJson('["a", "b"]', AskAnswerShape).ok).toBe(false);
  });

  test("an answer wrapped in prose or code fences is still read", () => {
    const r = parseAiJson('Here you go:\n```json\n{"grounded": ["Chase the two late payers first."]}\n```', AskAnswerShape);
    expect(r.ok && r.data.grounded).toEqual(["Chase the two late payers first."]);
  });

  test("the reason names the field and what was wrong", () => {
    const r = parseAiJson('{"grounded": []}', AskAnswerShape);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.problem).toContain('"grounded"');
      expect(r.problem).toContain("at least one short paragraph");
      expect(retryNote(r.problem)).toContain("DID NOT MATCH THE FORMAT");
    }
  });
});

describe("Ask answers", () => {
  test("one paragraph given as text is read as a list, and blanks are dropped", () => {
    const one = parseAiJson('{"grounded": "Raise the price on repeat contracts."}', AskAnswerShape);
    expect(one.ok && one.data.grounded).toEqual(["Raise the price on repeat contracts."]);
    const blanks = parseAiJson('{"grounded": ["", "  ", "Keep this one.", 42]}', AskAnswerShape);
    expect(blanks.ok && blanks.data.grounded).toEqual(["Keep this one."]);
  });

  test("other fields are kept for the route to read", () => {
    const r = parseAiJson('{"grounded": ["A"], "interpretation": "B", "words": {"title": "T", "body": "Hello there"}}', AskAnswerShape);
    expect(r.ok && (r.data as Record<string, unknown>).interpretation).toBe("B");
    expect(r.ok && (r.data as Record<string, unknown>).words).toEqual({ title: "T", body: "Hello there" });
  });

  test("only blank paragraphs is a miss", () => {
    expect(parseAiJson('{"grounded": ["", " "]}', AskAnswerShape).ok).toBe(false);
  });
});

describe("Brief answers", () => {
  test("a broken section is left out instead of failing the whole brief", () => {
    const r = parseAiJson(
      JSON.stringify({ title: "Your week", sections: [{ heading: "Cash", paragraphs: "Collect the 590,000 owed." }, { paragraphs: ["no heading"] }, { heading: "Empty" }, "junk"] }),
      BriefShape,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data.title).toBe("Your week");
      expect(r.data.sections).toHaveLength(1);
      expect(r.data.sections[0].paragraphs).toEqual(["Collect the 590,000 owed."]);
    }
  });

  test("no usable section is a miss with a precise reason", () => {
    const r = parseAiJson('{"sections": [{"heading": "Only a heading"}]}', BriefShape);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.problem).toContain('"sections"');
    const missing = parseAiJson('{"title": "x"}', BriefShape);
    expect(!missing.ok && missing.problem).toContain('"sections"');
  });
});

describe("Insights answers", () => {
  test("an insight with neither title nor summary is left out", () => {
    const r = parseAiJson('{"insights": [{"title": "Late payers"}, {"confidence": 60}, {"summary": "Two clients pay at 60 days"}]}', InsightsShape);
    expect(r.ok && r.data.insights).toHaveLength(2);
  });

  test("none usable is a miss", () => {
    expect(parseAiJson('{"insights": [{}]}', InsightsShape).ok).toBe(false);
  });
});

describe("Draft answers", () => {
  test("the body is trimmed and carriage returns removed", () => {
    const r = parseAiJson(JSON.stringify({ title: "Reminder", body: "  Hello Mr Otieno,\r\nyour invoice is now due.  " }), DraftShape);
    expect(r.ok && r.data.body).toBe("Hello Mr Otieno,\nyour invoice is now due.");
  });

  test("a body too short to send is a miss with a reason", () => {
    const r = parseAiJson('{"title": "Hi", "body": "Hi"}', DraftShape);
    expect(!r.ok && r.problem).toContain('"body"');
  });

  test("a subject given as null is read as none", () => {
    const r = parseAiJson('{"subject": null, "body": "Thank you for your order last week."}', DraftShape);
    expect(r.ok && r.data.subject).toBeUndefined();
  });
});

describe("Check-in turns", () => {
  test('"true" written as a word still marks the reply urgent', () => {
    const r = parseAiJson('{"reply": "That is serious.", "urgent": "true"}', CheckinTurnShape);
    expect(r.ok && r.data.urgent).toBe(true);
    const no = parseAiJson('{"reply": "Good.", "urgent": "no"}', CheckinTurnShape);
    expect(no.ok && no.data.urgent).toBe(false);
  });

  test("a missing reply is a miss", () => {
    expect(parseAiJson('{"followUp": "What happened?"}', CheckinTurnShape).ok).toBe(false);
    expect(parseAiJson('{"reply": "   "}', CheckinTurnShape).ok).toBe(false);
  });
});

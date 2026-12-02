// Reading the AI's JSON answers, checked with zod in one place.
//
// Each feature describes the shape its answer must have. An answer that nearly fits is read
// generously (one paragraph given as text instead of a list, "true" given as a word, one
// broken item in a list), so the owner gets it without waiting for a second try. An answer
// that doesn't fit gets a precise reason the model can act on ("sections" must hold at least
// one section…), instead of a generic "your answer was not valid JSON".
//
// Shape only: what an answer says (its figures, its tone) is still checked by each feature.

import { z } from "zod";
import { extractJson } from "./checkup";

export type AiJson<T> = { ok: true; data: T } | { ok: false; problem: string };

/** Reads the JSON in an AI answer and checks it against `schema`. */
export function parseAiJson<T>(raw: string | null | undefined, schema: z.ZodType<T>): AiJson<T> {
  const json = extractJson<unknown>(raw);
  if (json === null || typeof json !== "object" || Array.isArray(json)) {
    return { ok: false, problem: "it was not a single JSON object" };
  }
  const result = schema.safeParse(json);
  if (result.success) return { ok: true, data: result.data };
  return { ok: false, problem: describeIssues(result.error.issues) };
}

/** The note sent with a second try, so the model fixes exactly what was wrong. */
export function retryNote(problem: string): string {
  return `YOUR PREVIOUS ANSWER DID NOT MATCH THE FORMAT: ${problem}. Output ONLY the raw JSON object in the format asked for — no prose before or after, no markdown fences.`;
}

function describeIssues(issues: readonly { path: PropertyKey[]; message: string }[]): string {
  return issues
    .slice(0, 4)
    .map((issue) => {
      const where = issue.path.reduce<string>(
        (s, p) => (typeof p === "number" ? `${s}[${p}]` : s ? `${s}.${String(p)}` : String(p)),
        "",
      );
      return where ? `"${where}" ${issue.message}` : issue.message;
    })
    .join("; ");
}

// ---- Shapes shared by features ------------------------------------------------------------

const nonEmptyText = z.string().trim().min(1);

/** True for true, "true" or "yes"; false for anything else. */
export const flag = z.preprocess((v) => v === true || (typeof v === "string" && /^(true|yes)$/i.test(v.trim())), z.boolean());

/**
 * A list in which items that don't fit `item` are left out rather than failing the whole
 * answer; at least `min` must remain.
 */
export function listOf<T>(item: z.ZodType<T>, min: number, message: string) {
  return z
    .array(z.unknown(), { error: "must be a list" })
    .transform((list) =>
      list.flatMap((x) => {
        const r = item.safeParse(x);
        return r.success ? [r.data] : [];
      }),
    )
    .pipe(z.array(z.custom<T>()).min(min, message));
}

/** Paragraphs of text: one string is read as one paragraph; blanks and non-text are left out. */
export function textList(min: number, message: string) {
  return z.preprocess((v) => (typeof v === "string" ? [v] : v), listOf(nonEmptyText, min, message));
}

/** Optional text: a number is read as text; anything else as nothing. */
export const looseText = z.preprocess(
  (v) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : undefined),
  z.string().optional(),
);

const hasText = (v: unknown) => typeof v === "string" && v.trim().length > 0;

// ---- Each feature's answer -------------------------------------------------------------------

/** Ask: the answer's paragraphs (other fields are read by the route itself). */
export const AskAnswerShape = z.looseObject({
  grounded: textList(1, "must hold at least one short paragraph that answers the question"),
});

/** A brief section: a heading with paragraphs or bullets. */
const BriefSectionShape = z
  .looseObject({
    heading: nonEmptyText,
    paragraphs: textList(0, "").optional(),
    bullets: textList(0, "").optional(),
  })
  .refine((s) => (s.paragraphs?.length ?? 0) + (s.bullets?.length ?? 0) > 0);

export const BriefShape = z.looseObject({
  title: looseText,
  sections: listOf(BriefSectionShape, 1, 'must hold at least one section, each with a "heading" and "paragraphs" or "bullets"'),
});

/** Insights: each one needs a title or a summary to be worth showing. */
export const InsightsShape = z.looseObject({
  insights: listOf(
    z.looseObject({}).refine((r) => hasText(r.title) || hasText(r.summary)),
    1,
    'must hold at least one insight, each with a "title" and a "summary"',
  ),
});

/** A draft to send: the words themselves are required. */
export const DraftShape = z.looseObject({
  title: looseText,
  subject: looseText,
  body: z.preprocess(
    (v) => (typeof v === "string" ? v.replace(/\r/g, "").trim() : v),
    z.string({ error: "must be the full text to send" }).min(15, "must be the full text to send (at least a sentence)"),
  ),
});

/** One check-in turn: a reply, maybe one follow-up question, and whether it's urgent. */
export const CheckinTurnShape = z.looseObject({
  reply: z.string({ error: "must be your reply to what they said" }).trim().min(1, "must be your reply to what they said"),
  followUp: looseText,
  urgent: flag.optional(),
});

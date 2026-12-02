-- 010: a record of every calculator use (src/lib/calculator-records.ts), for the weekly
-- review in Admin → Calculators. Additive and safe to re-run.
--
-- Holds owners' business figures and questions under internal ids only (never names or
-- email addresses). Mention it in the privacy policy.

CREATE TABLE IF NOT EXISTS "CalculatorUse" (
  "id"          TEXT PRIMARY KEY,
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  "feature"     TEXT NOT NULL,
  "userId"      TEXT,
  "workspaceId" TEXT,
  -- done | missing | refused | no-calculator | fallback | correction
  "kind"        TEXT NOT NULL,
  "calc"        TEXT,
  "question"    TEXT,
  -- the working, the missing figures, the reason refused, or the sum asked for
  "detail"      TEXT,
  "inputs"      JSONB
);

CREATE INDEX IF NOT EXISTS "CalculatorUse_createdAt_idx" ON "CalculatorUse" ("createdAt");
CREATE INDEX IF NOT EXISTS "CalculatorUse_kind_createdAt_idx" ON "CalculatorUse" ("kind", "createdAt");

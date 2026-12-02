-- 011: switches a platform administrator changes inside the app (src/lib/app-settings.ts),
-- so nothing has to change in the hosting environment's settings. The first one is the
-- calculators switch in Admin → Calculators. Additive and safe to re-run.
--
-- Holds switches and their last change only: never secrets or keys.

CREATE TABLE IF NOT EXISTS "AppSetting" (
  "key"       TEXT PRIMARY KEY,
  "value"     JSONB NOT NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- internal user id of the administrator who last changed it
  "updatedBy" TEXT
);

"use client";
// Admin → Calculators: the weekly review of how Nellovia's calculators served owners' money
// questions, and what to fix next (GET /api/admin/calculators).

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { InfoBanner, PageHeader, SectionCard } from "@/components/shared/layout";

type Count = { label: string; count: number };
type CalculatorSwitch = { on: boolean; ready: boolean; changedAt: string | null };
type Review = {
  ok?: boolean;
  switch?: CalculatorSwitch | null;
  applied?: boolean;
  days?: number;
  kinds?: Count[];
  calcs?: Count[];
  noCalculator?: Count[];
  missing?: Count[];
  refused?: Count[];
  fallbacks?: Count[];
  corrections?: { question: string | null; detail: string | null; createdAt: string }[];
  recent?: { feature: string; kind: string; calc: string | null; question: string | null; detail: string | null; createdAt: string }[];
  error?: string;
};

const CALC_NAMES: Record<string, string> = {
  add_up: "Adding up",
  percent_change: "Percentage change",
  loan_cost: "Cost of a loan",
  sales_to_cover: "Sales needed to cover a cost",
  cash_runway: "How long cash lasts",
  compare_options: "Comparing two options",
  none: "No calculator for it",
};

const KIND_NAMES: Record<string, string> = {
  done: "Exact figure given",
  missing: "Asked the owner for a missing figure",
  refused: "Refused by the checks",
  "no-calculator": "No calculator for it",
  fallback: "Fell back to the answer without sums",
  correction: "Owner corrected a figure",
};

function CountList({ rows, empty, names }: { rows?: Count[]; empty: string; names?: Record<string, string> }) {
  if (!rows?.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((r) => (
        <li key={r.label} className="flex items-start justify-between gap-4 py-2 text-sm">
          <span className="min-w-0 break-words">{names?.[r.label] ?? (r.label || "—")}</span>
          <span className="shrink-0 font-semibold tabular-nums">{r.count}</span>
        </li>
      ))}
    </ul>
  );
}

export function CalculatorReview() {
  const [days, setDays] = useState(7);
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState("");
  const [switching, setSwitching] = useState(false);

  async function setOn(on: boolean) {
    setSwitching(true);
    try {
      const response = await fetch("/api/admin/calculators", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ on }),
      });
      const result = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; switch?: CalculatorSwitch };
      if (!response.ok || !result.ok || !result.switch) throw new Error(result.error || "The switch could not be changed.");
      const changed = result.switch;
      setReview((current) => (current ? { ...current, switch: changed } : current));
      toast.success(changed.on ? "Calculators are on" : "Calculators are off");
    } catch (caught) {
      toast.error("Not changed", { description: caught instanceof Error ? caught.message : "Please try again." });
    } finally {
      setSwitching(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    fetch(`/api/admin/calculators?days=${days}`, { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const result = (await response.json().catch(() => ({}))) as Review;
        if (!response.ok || !result.ok) throw new Error(result.error || "The calculator review could not be loaded.");
        setReview(result);
      })
      .catch((caught: unknown) => {
        if (caught instanceof Error && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "The calculator review could not be loaded.");
      });
    return () => controller.abort();
  }, [days]);

  const total = review?.kinds?.reduce((s, k) => s + (k.label === "correction" ? 0 : k.count), 0) ?? 0;
  const exact = review?.kinds?.find((k) => k.label === "done")?.count ?? 0;

  return (
    <div>
      <PageHeader
        title="Calculators"
        description="How owners' money questions were answered, and what to fix next. Review it weekly: add a calculator for sums owners keep asking for, a checkup question for figures often missing, and a rule for inputs owners keep correcting."
      />

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Period">
        {[7, 30, 90].map((d) => (
          <Button key={d} size="sm" variant={days === d ? "default" : "outline"} aria-pressed={days === d} onClick={() => {
              setReview(null);
              setError("");
              setDays(d);
            }}>
            Last {d} days
          </Button>
        ))}
      </div>

      {error ? <InfoBanner tone="danger">{error}</InfoBanner> : null}
      {!review && !error ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Loading…
        </p>
      ) : null}
      {review?.switch ? (
        <SectionCard
          className="mb-4"
          title="Calculators switch"
          description="Turns the sums in Ask on or off for every owner. Takes effect within 30 seconds; nothing in the hosting settings needs to change."
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0 text-sm">
              <p className="font-medium">{review.switch.on ? "On" : "Off"}</p>
              <p className="mt-0.5 text-muted-foreground">
                {review.switch.on
                  ? "Money questions in Ask get exact figures worked out in code, with the working shown to the owner."
                  : "Ask answers as it did before calculators: no sums are worked out."}
              </p>
              {review.switch.changedAt ? (
                <p className="mt-0.5 text-xs text-muted-foreground">Last changed {new Date(review.switch.changedAt).toLocaleString()}</p>
              ) : null}
            </div>
            <Switch
              checked={review.switch.on}
              disabled={switching || !review.switch.ready}
              aria-label="Calculators on"
              onCheckedChange={(on) => void setOn(on)}
            />
          </div>
          {!review.switch.ready ? (
            <p className="mt-3 text-sm text-amber-700">Apply prisma/sql/011_app_setting.sql to use this switch. Until then calculators stay on.</p>
          ) : null}
        </SectionCard>
      ) : null}
      {review && !review.applied ? (
        <InfoBanner tone="warning" title="Records aren't being kept yet">
          Apply prisma/sql/010_calculator_use.sql through the database release process. Until then, calculator uses are only written to the server log.
        </InfoBanner>
      ) : null}

      {review?.applied ? (
        <div className="space-y-4">
          <InfoBanner tone="info">
            {total === 0
              ? "No calculator use in this period yet."
              : `${exact} of ${total} sums asked for (${Math.round((exact / total) * 100)}%) gave the owner an exact figure.`}
          </InfoBanner>
          <div className="grid gap-4 lg:grid-cols-2">
            <SectionCard title="What happened" description="Every sum asked for, by outcome.">
              <CountList rows={review.kinds} empty="Nothing yet." names={KIND_NAMES} />
            </SectionCard>
            <SectionCard title="Calculators used" description="Exact figures given, by calculator.">
              <CountList rows={review.calcs} empty="Nothing yet." names={CALC_NAMES} />
            </SectionCard>
            <SectionCard title="Sums no calculator does" description="Candidates for the next calculator.">
              <CountList rows={review.noCalculator} empty="None — every sum asked for had a calculator." />
            </SectionCard>
            <SectionCard title="Figures owners hadn't given" description="Candidates for a checkup question.">
              <CountList rows={review.missing} empty="None missing." />
            </SectionCard>
            <SectionCard title="Refused by the checks" description="Usually the AI picking a figure the owner never gave.">
              <CountList rows={review.refused} empty="Nothing refused." />
            </SectionCard>
            <SectionCard title="Fell back" description="Sums were done, but the answer used them didn't arrive in time or in shape.">
              <CountList rows={review.fallbacks} empty="No fallbacks." />
            </SectionCard>
          </div>
          <SectionCard title="Owners correcting a figure" description="The most useful signal: where the AI picked up the wrong number.">
            {review.corrections?.length ? (
              <ul className="divide-y divide-slate-100">
                {review.corrections.map((c, i) => (
                  <li key={i} className="py-2 text-sm">
                    <p className="font-medium">{c.question}</p>
                    {c.detail ? <p className="mt-0.5 text-muted-foreground">After: {c.detail}</p> : null}
                    <p className="mt-0.5 text-xs text-muted-foreground">{new Date(c.createdAt).toLocaleString()}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No corrections.</p>
            )}
          </SectionCard>
          <SectionCard title="Latest uses">
            {review.recent?.length ? (
              <ul className="divide-y divide-slate-100">
                {review.recent.map((r, i) => (
                  <li key={i} className="py-2 text-sm">
                    <p>
                      <span className="font-medium">{KIND_NAMES[r.kind] ?? r.kind}</span>
                      {r.calc ? ` · ${CALC_NAMES[r.calc] ?? r.calc}` : ""} · {r.feature}
                    </p>
                    {r.question ? <p className="mt-0.5 text-muted-foreground">Q: {r.question}</p> : null}
                    {r.detail ? <p className="mt-0.5 break-words">{r.detail}</p> : null}
                    <p className="mt-0.5 text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleString()}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing yet.</p>
            )}
          </SectionCard>
        </div>
      ) : null}
    </div>
  );
}

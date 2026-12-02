"use client";
// Screen 70 — Reports / Brief Archive: previous weekly and monthly reports,
// with a Custom tab explaining the upcoming composer.
// A real owner's workspace can generate its FIRST brief with AI from their
// checkup facts — listed here with the same provenance honesty as everywhere.

import React, { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useBizz } from "@/lib/store";
import { BRIEF_ARCHIVE } from "@/lib/data/operations";
import { ownerMonthsFromEntries } from "@/lib/data/user-business";
import { buildBusinessContext, coachingContext } from "@/lib/ai-context";
import { challengesContext } from "@/lib/challenges";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/layout";
import { EmptyState } from "@/components/shared/states";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowRight, FileText, FolderOpen } from "lucide-react";
import type { ScreenProps } from "../view-types";

const KIND_CLS: Record<string, string> = {
  Weekly: "border-brand-200 bg-brand-50 text-brand-700",
  Monthly: "border-teal-200 bg-teal-50 text-teal-700",
};

export function ReportsArchive({ params: _params }: ScreenProps) {
  const navigate = useBizz((s) => s.navigate);
  const businessId = useBizz((s) => s.businessId);
  const userWorkspace = useBizz((s) => s.userWorkspace);
  const facts = useBizz((s) => s.checkup.facts);
  const diagnosis = useBizz((s) => s.checkup.diagnosis);
  const transcript = useBizz((s) => s.checkup.transcript);
  const coach = useBizz((s) => s.coach);
  const challenges = useBizz((s) => s.challenges);
  const manualEntries = useBizz((s) => s.manualEntries);
  const aiBrief = useBizz((s) => s.aiBrief);
  const setAiBrief = useBizz((s) => s.setAiBrief);
  const [tab, setTab] = useState<"weekly" | "monthly" | "custom">("weekly");
  const [generating, setGenerating] = useState(false);

  const isOwnerWorkspace = businessId === "user-workspace";

  async function generateBrief() {
    if (!facts) return;
    setGenerating(true);
    try {
      const res = await fetch("/api/brief/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspaceName: userWorkspace?.name,
          country: userWorkspace?.country,
          kind: tab === "monthly" ? "monthly" : "weekly",
          facts,
          // The brief builds on the checkup, the diagnosis and how far the owner is with the plan.
          context: buildBusinessContext({
            workspace: userWorkspace,
            facts,
            diagnosis,
            months: ownerMonthsFromEntries(manualEntries).slice(-3).map((m) => ({ label: m.label, revenue: m.revenue, enquiries: m.enquiries, customers: m.customers })),
            // What they are trying, what check-ins showed and what they said there, and their challenges.
            coaching: coachingContext(coach, "user-workspace"),
            challenges: challengesContext(challenges.filter((c) => c.workspaceId === "user-workspace")),
            transcript,
          }),
          months: ownerMonthsFromEntries(manualEntries).slice(-3).map((m) => ({ label: m.label, revenue: m.revenue, enquiries: m.enquiries, customers: m.customers })),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; brief?: typeof aiBrief; error?: string };
      if (data?.ok && data.brief) {
        setAiBrief(data.brief);
        toast.success("Your brief is ready", { description: "Built on your checkup, diagnosis and plan — every figure checked against your answers." });
      } else {
        toast.error("Could not write the brief", { description: "Nothing was invented in the attempt. Please try again in a moment." });
      }
    } catch {
      toast.error("Could not reach the report writer", { description: "Check your connection and try again." });
    } finally {
      setGenerating(false);
    }
  }

  // Briefs belong to the workspace that generated them — sample reports never
  // appear inside a user's own workspace. The owner's own AI brief shows under
  // its own kind tab.
  const ownBriefs = aiBrief && isOwnerWorkspace ? [{ ...aiBrief, kind: aiBrief.kind === "monthly" ? "Monthly" : "Weekly", status: "Ready", route: aiBrief.kind === "monthly" ? "brief/monthly" : "brief/weekly" }] : [];
  const allBriefs = [...BRIEF_ARCHIVE.filter((b) => b.businessId === businessId), ...ownBriefs];
  const weekly = allBriefs.filter((b) => b.kind === "Weekly");
  const monthly = allBriefs.filter((b) => b.kind === "Monthly");
  const visible = tab === "weekly" ? weekly : tab === "monthly" ? monthly : [];

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Every weekly brief and monthly review is archived here. Briefs are generated automatically from your data — Monday mornings for weekly, the first of the month for monthly."
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList className="mb-4">
          <TabsTrigger value="weekly">
            Weekly <span className="ml-1.5 rounded-full bg-slate-200/70 px-1.5 text-xs tnum text-slate-600">{weekly.length}</span>
          </TabsTrigger>
          <TabsTrigger value="monthly">
            Monthly <span className="ml-1.5 rounded-full bg-slate-200/70 px-1.5 text-xs tnum text-slate-600">{monthly.length}</span>
          </TabsTrigger>
          <TabsTrigger value="custom">
            Custom <span className="ml-1.5 rounded-full bg-slate-200/70 px-1.5 text-xs tnum text-slate-600">0</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-0">
          {tab === "custom" ? (
            <EmptyState
              icon={<FolderOpen className="size-5" />}
              title="No custom reports yet"
              description="Custom reports can be composed from any date range — coming to the MVP after GA feedback."
            />
          ) : visible.length === 0 ? (
            <EmptyState
              icon={generating ? <Loader2 className="size-5 animate-spin" /> : <FileText className="size-5" />}
              title={isOwnerWorkspace && facts ? "Your first brief is ready to be written" : "No reports in this view"}
              description={
                isOwnerWorkspace && facts
                  ? `The report writer can draft your first ${tab} brief right now from what you told us — what you sell, your channels, your goal and the trends you described. No invented figures; data gaps are named, not papered over.`
                  : businessId === "user-workspace"
                    ? `No briefs yet for ${userWorkspace?.name ?? "your workspace"}. Reports start once real data flows in — entered totals, an upload or a connected source.`
                    : "Reports appear here as soon as the first brief is generated for this workspace."
              }
              actions={
                isOwnerWorkspace && facts ? (
                  <Button
                    size="sm"
                    className="bg-brand-600 hover:bg-brand-700"
                    disabled={generating}
                    onClick={() => void generateBrief()}
                  >
                    {generating ? (
                      <>
                        <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden />
                        Writing your brief…
                      </>
                    ) : (
                      <>
                        <Sparkles className="mr-1.5 size-3.5" aria-hidden />
                        Generate my first {tab} brief
                      </>
                    )}
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-slate-50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-medium">Kind</th>
                    <th className="px-4 py-3 font-medium">Period</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 text-right font-medium">View</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((b) => (
                    <tr key={b.id} className="border-b last:border-0 hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <Badge variant="outline" className={`font-normal ${KIND_CLS[b.kind] ?? ""}`}>
                          {b.kind}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 font-medium tnum">{b.period}</td>
                      <td className="px-4 py-3">
                        <Badge variant="outline" className="border-emerald-200 bg-emerald-50 font-normal text-emerald-700">
                          {b.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button size="sm" variant="outline" onClick={() => navigate(b.route)} aria-label={`View ${b.kind.toLowerCase()} brief for ${b.period}`}>
                          View <ArrowRight className="size-3.5" aria-hidden />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <p className="mt-6 text-xs text-muted-foreground">
        {allBriefs.length
          ? `${allBriefs.length} archived report${allBriefs.length === 1 ? "" : "s"} · status shows whether the brief finished generating and is ready to read.`
          : "Briefs are written from your workspace's own data — they appear here once the first one is generated."}
      </p>
    </div>
  );
}

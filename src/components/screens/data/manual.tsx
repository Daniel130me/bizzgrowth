"use client";
// Screens 57–58 — Manual Data Entry + Manual Data History.
// For a USER'S OWN workspace these screens are real: entered totals persist to
// the store, appear on Home as "Your numbers", and never carry sample values.

import { useState } from "react";
import { Eye, FileSpreadsheet, PenLine, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/shared/states";
import { InfoBanner, PageHeader, SectionCard } from "@/components/shared/layout";
import { ProvenanceBadge } from "@/components/shared/badges";
import { useBizz } from "@/lib/store";
import { backTarget } from "@/lib/router";
import { getBusiness } from "@/lib/data/businesses";
import { MANUAL_ENTRIES } from "@/lib/data/operations";
import { recentMonthLabels } from "@/lib/data/user-business";
import { currencySymbol } from "@/lib/checkup-math";
import type { ManualEntry } from "@/lib/types";
import type { ViewMap } from "../view-types";

const DEMO_PERIODS = ["September 2026", "August 2026", "July 2026"];

interface FieldDef {
  id: string;
  label: string;
  /** An amount of money: shown with the business's own currency. */
  money?: boolean;
  hint?: string;
}

// Labels are also how the totals are read back (src/lib/data/user-business.ts matches
// "revenue", "spend", "enquir", "customer", "order", "visitor") — keep those words in them.
const FIELDS = {
  service: [
    { id: "revenue", label: "Revenue", money: true, hint: "All the money that came in from sales" },
    { id: "customers", label: "Customers", hint: "How many paid you" },
    { id: "enquiries", label: "Enquiries", hint: "How many people asked about buying" },
    { id: "spend", label: "Marketing spend", money: true, hint: "Ads, promotions, flyers" },
  ] as FieldDef[],
  ecommerce: [
    { id: "revenue", label: "Revenue", money: true, hint: "All the money that came in from sales" },
    { id: "orders", label: "Orders", hint: "How many orders were paid for" },
    { id: "enquiries", label: "Enquiries (messages and DMs)", hint: "People who messaged or asked about buying" },
    { id: "spend", label: "Marketing spend", money: true, hint: "Ads, promotions, influencers" },
    { id: "traffic", label: "Website visitors", hint: "Only if you have a website" },
  ] as FieldDef[],
};

/** How many past months an owner can enter: a year shows a trend and a season. */
const OWNER_MONTHS = 12;

/** What a saved label means — the same words the totals are read back by, so older labels still match. */
const FIELD_WORDS: Record<string, RegExp> = {
  revenue: /revenue/i,
  spend: /spend/i,
  enquiries: /enquir/i,
  customers: /customer/i,
  orders: /order/i,
  traffic: /traffic|visitor/i,
};
const metricFor = (entry: ManualEntry | undefined, fieldId: string) => entry?.metrics.find((m) => FIELD_WORDS[fieldId]?.test(m.label));

const SEPTEMBER_PREFILL: Record<BusinessTypeKey, Record<string, string>> = {
  service: { spend: "370000", enquiries: "277", customers: "49", revenue: "6000000" },
  ecommerce: { traffic: "18430", orders: "740", revenue: "6200000", spend: "530000" },
};

type BusinessTypeKey = "service" | "ecommerce";
type Precision = "exact" | "approximate" | "range";

// ---------- Screen 57 — Manual Data Entry ----------

/** "Back to Performance" — where Back goes, said plainly. */
function backLabel(route: string): string {
  const names: Record<string, string> = {
    performance: "Performance",
    home: "Home",
    data: "Data Centre",
    "manual-history": "manual entries",
    insights: "Insights",
    "setup-complete": "setup",
    integrations: "sources",
  };
  const page = names[route.split("/")[0]];
  return page ? `Back to ${page}` : "Back";
}

function ManualEntryScreen() {
  const businessId = useBizz((s) => s.businessId);
  const userWorkspace = useBizz((s) => s.userWorkspace);
  const navigate = useBizz((s) => s.navigate);
  const addManualEntry = useBizz((s) => s.addManualEntry);
  const userName = useBizz((s) => s.user.name);
  const business = getBusiness(businessId, userWorkspace);

  const allEntries = useBizz((s) => s.manualEntries);

  const type: BusinessTypeKey = business.type;
  const fields = FIELDS[type];

  // A real owner's workspace starts BLANK — sample totals are never prefilled.
  const isUserWorkspace = businessId === "user-workspace";
  const cur = isUserWorkspace ? currencySymbol(userWorkspace?.currency) : "₦";
  // The owner's months already entered, by month — picking one opens it to edit, never blank.
  const entered = new Map(allEntries.filter((e) => e.businessId === "user-workspace").map((e) => [e.period, e]));
  // Real calendar months for the owner, newest first; the sample periods stay for demo workspaces.
  const periods = isUserWorkspace ? recentMonthLabels(OWNER_MONTHS).reverse() : DEMO_PERIODS;
  // Start on the latest finished month not yet entered (this month isn't over yet).
  const firstOpen = (from: string[]) => from.find((p) => !entered.has(p));
  const startPeriod = isUserWorkspace ? (firstOpen(periods.slice(1)) ?? periods[1] ?? periods[0]) : periods[0];

  const valuesFor = (p: string): Record<string, string> => {
    if (!isUserWorkspace) return p === DEMO_PERIODS[0] ? SEPTEMBER_PREFILL[type] : {};
    const e = entered.get(p);
    if (!e) return {};
    return Object.fromEntries(fields.flatMap((f) => {
      const m = metricFor(e, f.id);
      return m ? [[f.id, m.value]] : [];
    }));
  };
  const precisionsFor = (p: string): Record<string, Precision> => {
    const e = isUserWorkspace ? entered.get(p) : undefined;
    return Object.fromEntries(fields.map((f) => [f.id, (metricFor(e, f.id)?.precision ?? "exact") as Precision]));
  };

  const [period, setPeriod] = useState(startPeriod);
  const [values, setValues] = useState<Record<string, string>>(() => valuesFor(startPeriod));
  const [precisions, setPrecisions] = useState<Record<string, Precision>>(() => precisionsFor(startPeriod));
  const editing = isUserWorkspace && entered.has(period);

  function switchPeriod(p: string) {
    setPeriod(p);
    setValues(valuesFor(p));
    setPrecisions(precisionsFor(p));
  }

  function save(andNext = false) {
    const filled = fields.filter((f) => (values[f.id] ?? "").trim().length > 0);
    if (filled.length === 0) {
      toast.error("Enter at least one value", { description: "Partial months are fine — leave fields you don't know blank." });
      return;
    }

    if (isUserWorkspace) {
      // Persist the owner's own numbers — these power "Your numbers" on Home.
      // Editing a month keeps anything this form doesn't show (a figure saved under another kind of business).
      const kept = (entered.get(period)?.metrics ?? []).filter((m) => !fields.some((f) => FIELD_WORDS[f.id]?.test(m.label)));
      const entry: ManualEntry = {
        id: `own-${Date.now().toString(36)}`,
        businessId: "user-workspace",
        period,
        metrics: [
          ...filled.map((f) => ({
            label: f.label,
            value: (values[f.id] ?? "").trim(),
            precision: (precisions[f.id] ?? "exact") as Precision,
          })),
          ...kept,
        ],
        updatedBy: userName || "You",
        lastModified: new Date().toISOString().slice(0, 10),
        status: "unverified",
      };
      addManualEntry(entry);
    }

    const approximate = filled.filter((f) => (precisions[f.id] ?? "exact") !== "exact").length;
    toast.success(`${period} totals ${editing ? "updated" : "saved"}`, {
      description:
        approximate > 0
          ? `${approximate} value${approximate > 1 ? "s are" : " is"} marked as a rough figure.`
          : "Nellovia reads them in your answers, brief and check-ins.",
    });
    if (andNext && isUserWorkspace) {
      // Entering several months in a row: straight on to the next one not yet entered.
      const rest = periods.slice(periods.indexOf(period) + 1);
      const next = rest.find((p) => p !== period && !entered.has(p)) ?? rest[0];
      if (next) {
        switchPeriod(next);
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
    }
    // Back to where they came from (Performance, Home, Data…), where the new totals show.
    navigate(backTarget("manual-entry", "manual-history"));
  }

  // Cancel and Back return to the page they came from; opened directly, to the list of entries.
  const returnTo = backTarget("manual-entry", "manual-history");

  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title="Enter monthly totals"
        description="One month at a time, as whole-month totals. Nellovia compares your months and shows you what changed."
        back={
          <Button variant="ghost" size="sm" className="-ml-2 mb-2" onClick={() => navigate(returnTo)}>
            {backLabel(returnTo)}
          </Button>
        }
      />

      <InfoBanner tone="info" title="Rough numbers are fine.">
        Enter what you know and leave the rest blank. Mark a number as rough if you're not sure, so it's never treated as exact.
      </InfoBanner>

      <div className="mt-5 space-y-5">
        <SectionCard title="Period">
          <div className="w-full sm:w-64">
            <Label htmlFor="entry-period">Month</Label>
            <Select value={period} onValueChange={switchPeriod}>
              <SelectTrigger id="entry-period" aria-label="Period" className="mt-1.5">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {periods.map((p, i) => (
                  <SelectItem key={p} value={p}>
                    {p}
                    {isUserWorkspace && entered.has(p) ? " · entered" : isUserWorkspace && i === 0 ? " · so far" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isUserWorkspace ? (
              <p className="mt-1.5 text-xs text-muted-foreground">
                {editing ? "You entered this month before — change what's wrong and save." : `${entered.size} of the last ${OWNER_MONTHS} months entered.`}
              </p>
            ) : null}
          </div>
        </SectionCard>

        <SectionCard title={isUserWorkspace ? `Totals for ${period}` : business.type === "service" ? "Service totals" : "Ecommerce totals"} description={`For ${isUserWorkspace ? (userWorkspace?.name ?? business.name) : business.name}.`}>
          <div className="grid gap-5 sm:grid-cols-2">
            {fields.map((f) => {
              const value = values[f.id] ?? "";
              return (
                <div key={f.id}>
                  <Label htmlFor={`field-${f.id}`}>{f.label}</Label>
                  {f.hint ? <p id={`hint-${f.id}`} className="mt-0.5 text-xs text-muted-foreground">{f.hint}</p> : null}
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="relative flex-1">
                      {f.money ? (
                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground" aria-hidden>
                          {cur}
                        </span>
                      ) : null}
                      <Input
                        id={`field-${f.id}`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        value={value}
                        onChange={(e) => setValues((v) => ({ ...v, [f.id]: e.target.value }))}
                        aria-describedby={f.hint ? `hint-${f.id}` : undefined}
                        style={f.money ? { paddingLeft: `${1.1 + cur.length * 0.55}rem` } : undefined}
                        placeholder="Leave blank if you don't know"
                      />
                    </div>
                  </div>
                  {value.trim().length > 0 ? (
                    <div className="mt-2 flex items-center gap-2">
                      <Label htmlFor={`precision-${f.id}`} className="text-xs text-muted-foreground">
                        How sure?
                      </Label>
                      <Select
                        value={precisions[f.id] ?? "exact"}
                        onValueChange={(p) => setPrecisions((pr) => ({ ...pr, [f.id]: p as Precision }))}
                      >
                        <SelectTrigger id={`precision-${f.id}`} size="sm" className="h-8 w-36" aria-label={`Precision for ${f.label}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="exact">Exact</SelectItem>
                          <SelectItem value="approximate">Rough figure</SelectItem>
                          {precisions[f.id] === "range" ? <SelectItem value="range">A range</SelectItem> : null}
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-muted-foreground">
            {isUserWorkspace
              ? `Whole-month totals for ${period}. Only you and Nellovia see them.`
              : period === DEMO_PERIODS[0]
                ? "September values are prefilled from your last submission — adjust if needed."
                : `No values recorded yet for ${period}.`}
          </p>
        </SectionCard>
      </div>

      <div className="mt-6 flex flex-col gap-2 sm:flex-row">
        <Button onClick={() => save()} className="flex-1">
          {editing ? "Update" : "Save"} {period}
        </Button>
        {isUserWorkspace ? (
          <Button variant="outline" onClick={() => save(true)} className="flex-1">
            Save and enter another month
          </Button>
        ) : null}
        <Button variant="ghost" className="flex-1" onClick={() => navigate(returnTo)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

// ---------- Screen 58 — Manual Data History ----------

function metricsJoined(entry: ManualEntry): string {
  return entry.metrics.map((m) => `${m.label} ${m.value}`).join(" · ");
}

function EntryStatusBadge({ status }: { status: ManualEntry["status"] }) {
  return status === "verified" ? (
    <Badge variant="outline" className="gap-1 border-emerald-200 bg-emerald-50 font-normal text-emerald-700">
      Verified
    </Badge>
  ) : (
    <Badge variant="outline" className="gap-1 border-amber-200 bg-amber-50 font-normal text-amber-700">
      Unverified
    </Badge>
  );
}

function ManualHistoryScreen() {
  const businessId = useBizz((s) => s.businessId);
  const userWorkspace = useBizz((s) => s.userWorkspace);
  const navigate = useBizz((s) => s.navigate);
  const business = getBusiness(businessId, userWorkspace);
  const storeEntries = useBizz((s) => s.manualEntries);
  const deleteManualEntry = useBizz((s) => s.deleteManualEntry);

  const isUserWorkspace = businessId === "user-workspace";
  // Owner's own entries come from the store; sample workspaces keep (locally editable) static records.
  const [demoEntries, setDemoEntries] = useState<ManualEntry[]>(() => MANUAL_ENTRIES.filter((e) => e.businessId === businessId));
  const entries = isUserWorkspace ? storeEntries : demoEntries;

  function removeEntry(id: string) {
    const entry = entries.find((e) => e.id === id);
    if (isUserWorkspace) {
      deleteManualEntry(id);
    } else {
      setDemoEntries((list) => list.filter((e) => e.id !== id));
    }
    toast.success("Entry deleted", { description: `${entry?.period ?? "Entry"} removed from manual records.` });
  }

  function editEntry(entry: ManualEntry) {
    toast("Opening editor", { description: `Update the values for ${entry.period}.` });
    navigate("manual-entry");
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <PageHeader
        title="Manual entries"
        description="Totals entered by your team. Values are labelled User supplied in analysis and count toward data coverage."
        back={
          <Button variant="ghost" size="sm" className="-ml-2 mb-2" onClick={() => navigate("data")}>
            Back to Data Centre
          </Button>
        }
        actions={
          <>
            <Button size="sm" onClick={() => navigate("manual-entry")}>
              <Plus className="mr-1.5 size-4" aria-hidden /> Add entry
            </Button>
            {isUserWorkspace ? null : (
              <Button size="sm" variant="outline" onClick={() => navigate("csv-upload")}>
                <FileSpreadsheet className="mr-1.5 size-4" aria-hidden /> Upload CSV
              </Button>
            )}
          </>
        }
      />

      {entries.length === 0 ? (
        <EmptyState
          icon={<PenLine className="size-5" />}
          title={`No manual entries for ${business.name} yet`}
          description={
            isUserWorkspace
              ? "Enter monthly totals and they appear on your Home as ‘Your numbers’ — labelled user supplied, never mixed with sample data."
              : "Enter monthly totals to unlock a Level-2 baseline diagnosis with zero connections — spend, enquiries, customers and revenue (or traffic and orders for ecommerce)."
          }
          actions={
            <>
              <Button size="sm" onClick={() => navigate("manual-entry")}>
                <Plus className="mr-1.5 size-4" aria-hidden /> Add first entry
              </Button>
              {isUserWorkspace ? null : (
                <Button size="sm" variant="outline" onClick={() => navigate("csv-upload")}>
                  <FileSpreadsheet className="mr-1.5 size-4" aria-hidden /> Upload CSV instead
                </Button>
              )}
            </>
          }
        />
      ) : (
        <Card className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Period</TableHead>
                  <TableHead className="min-w-72">Metrics</TableHead>
                  <TableHead>Updated by</TableHead>
                  <TableHead>Last modified</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap font-medium">{entry.period}</TableCell>
                    <TableCell className="max-w-md text-muted-foreground">
                      <span className="line-clamp-2 text-sm">{metricsJoined(entry)}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{entry.updatedBy}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{entry.lastModified}</TableCell>
                    <TableCell>
                      <EntryStatusBadge status={entry.status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Dialog>
                          <DialogTrigger asChild>
                            <Button variant="ghost" size="sm" aria-label={`View ${entry.period} entry`}>
                              <Eye className="size-4" aria-hidden />
                            </Button>
                          </DialogTrigger>
                          <DialogContent>
                            <DialogHeader>
                              <DialogTitle>{entry.period} — manual entry</DialogTitle>
                              <DialogDescription>
                                Entered by {entry.updatedBy} · last modified {entry.lastModified}
                              </DialogDescription>
                            </DialogHeader>
                            <div className="space-y-2.5">
                              {entry.metrics.map((m) => (
                                <div key={m.label} className="flex items-center justify-between gap-3 rounded-lg border p-3">
                                  <div>
                                    <p className="text-sm font-medium">{m.label}</p>
                                    <p className="text-xs text-muted-foreground">Precision: {m.precision}</p>
                                  </div>
                                  <p className="text-sm font-semibold tnum">{m.value}</p>
                                </div>
                              ))}
                            </div>
                            <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3">
                              <ProvenanceBadge provenance="user-supplied" />
                              <p className="text-xs text-muted-foreground">
                                These values appear in analysis marked as user supplied.
                              </p>
                            </div>
                          </DialogContent>
                        </Dialog>
                        <Button variant="ghost" size="sm" aria-label={`Edit ${entry.period} entry`} onClick={() => editEntry(entry)}>
                          <PenLine className="size-4" aria-hidden />
                        </Button>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="sm" aria-label={`Delete ${entry.period} entry`} className="text-red-600 hover:bg-red-50 hover:text-red-700">
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete {entry.period} entry?</AlertDialogTitle>
                              <AlertDialogDescription>
                                This removes the manual totals for {entry.period}. Coverage may drop and some analyses will note the
                                missing period.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => removeEntry(entry.id)} className="bg-red-600 hover:bg-red-700">
                                Delete entry
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      <p className="mt-4 text-xs text-muted-foreground">
        Status reflects whether another source confirms the totals. Verified entries came from a second source or a second person.
      </p>
    </div>
  );
}

export const views: ViewMap = {
  "manual-entry": ManualEntryScreen,
  "manual-history": ManualHistoryScreen,
};

// Browser side of error reporting (Next.js loads this file before the app starts).
// Off until NEXT_PUBLIC_SENTRY_DSN is set; the SDK is loaded only then.

import { PRIVATE_DATA_COLLECTION, SENTRY_DSN, tracesSampleRate } from "@/lib/monitoring";

if (SENTRY_DSN) {
  void import("@sentry/nextjs").then((Sentry) => {
    Sentry.init({
      dsn: SENTRY_DSN,
      environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
      tracesSampleRate: tracesSampleRate(),
      // No session recordings and no owner or business data: only errors and timings.
      dataCollection: PRIVATE_DATA_COLLECTION,
      replaysSessionSampleRate: 0,
      replaysOnErrorSampleRate: 0,
      beforeBreadcrumb(crumb) {
        // What an owner types or taps (UI breadcrumbs) and console text can hold business details — never sent.
        if (crumb.category === "ui.input" || crumb.category === "console") return null;
        return crumb;
      },
    });
  });
}

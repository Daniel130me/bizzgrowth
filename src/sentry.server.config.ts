// Server side of error reporting (loaded by src/instrumentation.ts only when a DSN is set).
import * as Sentry from "@sentry/nextjs";
import { PRIVATE_DATA_COLLECTION, SENTRY_DSN, tracesSampleRate } from "@/lib/monitoring";

Sentry.init({
  dsn: process.env.SENTRY_DSN ?? SENTRY_DSN,
  environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  tracesSampleRate: tracesSampleRate(),
  // No owner or business data: no bodies, AI inputs or outputs, cookies, headers or user details.
  dataCollection: PRIVATE_DATA_COLLECTION,
  beforeSend(event) {
    // Request bodies carry owners' business answers and AI prompts — never sent.
    if (event.request) {
      delete event.request.data;
      delete event.request.cookies;
      delete event.request.query_string;
    }
    return event;
  },
  beforeSendTransaction(event) {
    if (event.request) {
      delete event.request.data;
      delete event.request.cookies;
    }
    return event;
  },
});

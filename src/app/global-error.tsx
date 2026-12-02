"use client";
// Last resort: the whole app failed to draw. A plain page with a reload, and the error
// is reported (when Sentry is switched on). Screen crashes are caught earlier, per screen.

import { useEffect } from "react";
import { reportError } from "@/lib/monitoring";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    reportError(error, { where: "app", digest: error.digest });
  }, [error]);

  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#f8fafc", margin: 0 }}>
        <div style={{ maxWidth: 420, margin: "15vh auto", padding: 24, textAlign: "center" }} role="alert">
          <h1 style={{ fontSize: 18, color: "#0f172a" }}>Nellovia ran into a problem</h1>
          <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.6 }}>Your work is saved. Reloading the page usually fixes it.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ marginTop: 12, height: 40, padding: "0 16px", borderRadius: 8, border: 0, background: "#1DA1F2", color: "#fff", fontSize: 14, cursor: "pointer" }}
          >
            Reload
          </button>
        </div>
      </body>
    </html>
  );
}

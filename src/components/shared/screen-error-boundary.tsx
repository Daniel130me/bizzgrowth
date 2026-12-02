"use client";
// A crash on one screen stays on that screen: the owner sees a calm message with a way
// back, the menu keeps working, and the error is reported (when Sentry is switched on).
// Keyed by route in app-root, so moving to another screen always clears it.

import React from "react";
import { reportError } from "@/lib/monitoring";

interface Props {
  route: string;
  children: React.ReactNode;
}

interface State {
  failed: boolean;
}

export class ScreenErrorBoundary extends React.Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error("[screen]", this.props.route, error);
    reportError(error, { screen: this.props.route.split("/")[0] || "home" });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-md py-16 text-center" role="alert">
        <h1 className="text-lg font-semibold text-slate-900">This page ran into a problem</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Nothing you entered was lost. Try the page again, or go back home — everything else still works.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => this.setState({ failed: false })}
            className="h-10 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700"
          >
            Try again
          </button>
          <a href="#/home" className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Back to home
          </a>
        </div>
      </div>
    );
  }
}

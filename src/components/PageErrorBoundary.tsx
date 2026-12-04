import { Component, type ErrorInfo, type ReactNode } from "react";

export class PageErrorBoundary extends Component<{ children: ReactNode; fallbackTitle?: string }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override componentDidCatch(error: Error, info: ErrorInfo) { console.error("Page rendering failed", error, info.componentStack); }
  override render() {
    if (this.state.failed) return <section role="alert" className="mx-auto max-w-xl rounded-2xl border border-border bg-card p-6 text-center"><h2 className="text-lg font-semibold">{this.props.fallbackTitle ?? "This page is temporarily unavailable"}</h2><p className="mt-2 text-sm text-muted-foreground">Your account and wallet are unchanged. Please try again.</p><button type="button" className="mt-4 rounded-lg border border-input px-4 py-2 text-sm" onClick={() => this.setState({ failed: false })}>Try again</button></section>;
    return this.props.children;
  }
}

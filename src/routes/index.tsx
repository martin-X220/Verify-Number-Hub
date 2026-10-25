import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, Zap, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/AppShell";
import { flag } from "@/lib/format";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "VerifyNumber Hub — Virtual numbers for OTP verification" },
      { name: "description", content: "Instant virtual phone numbers for WhatsApp, Telegram, Instagram, TikTok, Gmail OTP verification. Pay with Paystack or Flutterwave." },
      { property: "og:title", content: "VerifyNumber Hub" },
      { property: "og:description", content: "Instant virtual numbers for OTP verification on any platform." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

const PLATS = ["WhatsApp", "Telegram", "Instagram", "TikTok", "Facebook", "Twitter", "Gmail"];

function Landing() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <Button asChild variant="outline" size="sm"><Link to="/auth">Sign in</Link></Button>
      </header>
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 md:pt-20">
        <div className="max-w-3xl">
          <span className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">{flag("NG")} {flag("US")} {flag("GB")} {flag("GH")} 100+ numbers live</span>
          <h1 className="mt-6 text-4xl font-extrabold leading-tight md:text-6xl">
            Virtual numbers for <span className="text-gradient-brand">instant OTP</span> verification.
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">Rent a number, receive your code in real time, and get refunded automatically if no SMS arrives.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild variant="hero" size="lg"><Link to="/auth">Get a number</Link></Button>
            <Button asChild variant="outline" size="lg"><Link to="/store">Browse store</Link></Button>
          </div>
        </div>
        <div className="mt-12 flex flex-wrap gap-2">
          {PLATS.map((p) => <span key={p} className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium">{p}</span>)}
        </div>
        <div className="mt-16 grid gap-4 md:grid-cols-3">
          {[
            { i: Zap, t: "Real-time inbox", d: "OTP codes land in your dashboard the moment they arrive." },
            { i: ShieldCheck, t: "No double sales", d: "Every number is locked to you before payment completes." },
            { i: RotateCcw, t: "Refund guarantee", d: "No code in 10 minutes? Cancel and get your money back." },
          ].map((f) => (
            <div key={f.t} className="rounded-2xl border border-border bg-card p-6">
              <f.i className="h-6 w-6 text-success" />
              <h3 className="mt-4 font-semibold">{f.t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.d}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

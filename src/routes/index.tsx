import { createFileRoute, Link } from "@tanstack/react-router";
import { ShieldCheck, Zap, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/AppShell";
import { flag } from "@/lib/format";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Verify Number Hub - Temporary Numbers for WhatsApp, Telegram & Instagram" },
      { name: "description", content: "Buy instant virtual numbers for WhatsApp, Telegram, Instagram, TikTok & Google on Verify Number Hub. Pay in Naira, get OTP in 5 seconds. Auto-refund if no code." },
      { property: "og:title", content: "Verify Number Hub - Temporary Numbers for WhatsApp, Telegram & Instagram" },
      { property: "og:description", content: "Buy instant virtual numbers for WhatsApp, Telegram, Instagram, TikTok & Google on Verify Number Hub. Pay in Naira, get OTP in 5 seconds. Auto-refund if no code." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://verify-number-hub.lovable.app/" },
      { property: "og:image", content: "https://verify-number-hub.lovable.app/og-image.jpg" },
      { name: "twitter:image", content: "https://verify-number-hub.lovable.app/og-image.jpg" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: "https://verify-number-hub.lovable.app/" }],
    scripts: [{ type: "application/ld+json", children: JSON.stringify(FAQ_LD) }],
  }),
  component: Landing,
});

const FAQS = [["How fast will I get my code?", "Most codes arrive in 5-30 seconds. Auto-refund if no code in 15 mins."], ["Do I need a SIM card?", "No. All numbers are virtual and temporary."], ["How do I pay?", "Fund wallet with Paystack - card, transfer, USSD in Naira."], ["What if number doesn't work?", "Click Cancel/Ban for a new number. No code = no charge."], ["Is my data safe?", "Yes. We never ask for your real number."]] as const;
const FAQ_LD = { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQS.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) };

const PLATS = ["WhatsApp", "Telegram", "Instagram", "TikTok", "Gmail"];

function Landing() {
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5" style={{ paddingTop: 'max(28px, env(safe-area-inset-top) + 16px)' }}>
        <Logo />
        <Button asChild variant="outline" size="sm"><Link to="/auth">Sign in</Link></Button>
      </header>
      <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 md:pt-20">
        <div className="max-w-3xl">
          <span className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground">{flag("NG")} {flag("US")} {flag("GB")} {flag("GH")} 200+Countries - Real Numbers</span>
          <h1 className="mt-6 text-4xl font-extrabold leading-tight md:text-6xl">
            Verify Any App In Seconds. <span className="text-gradient-brand">No SIM Needed.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-foreground">Rent a number, receive your code in real time, and get refunded automatically if no SMS arrives.</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild variant="hero" size="lg"><Link to="/auth">Get a number</Link></Button>
            <Button asChild variant="outline" size="lg"><Link to="/store">Browse store</Link></Button>
          </div>
        </div>
        <div className="mt-10 flex max-w-md items-center justify-between border-y border-border py-5">
          {[['200+', 'Countries'], ['5 Sec', 'Avg. Delivery'], ['24/7', 'Support']].map(([v, l], i) => (
            <div key={l} className="flex flex-1 items-center">
              {i > 0 && <div className="h-10 w-px bg-border" />}
              <div className="flex-1 text-center"><p className="text-2xl font-black text-foreground md:text-3xl">{v}</p><p className="mt-1 text-xs text-muted-foreground">{l}</p></div>
            </div>
          ))}
        </div>
        <h2 className="mt-12 text-xl font-bold">Supported apps</h2>
        <div className="mt-4 flex flex-wrap gap-2">
          {PLATS.map((p) => <span key={p} className="rounded-lg border border-border bg-card px-4 py-2 text-sm font-medium">{p}</span>)}
        </div>
        <h2 className="mt-16 text-xl font-bold">Why Verify Number Hub</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {[
            { i: Zap, t: "Real-time inbox", d: "OTP codes land in your dashboard the moment they arrive." },
            { i: ShieldCheck, t: "No double sales", d: "Every number is locked to you before payment completes." },
            { i: RotateCcw, t: "Refund guarantee", d: "No code in 15 minutes? It's cancelled and refunded automatically." },
          ].map((f) => (
            <div key={f.t} className="rounded-2xl border border-border bg-card p-6">
              <f.i className="h-6 w-6 text-success" />
              <h3 className="mt-4 font-semibold">{f.t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.d}</p>
            </div>
          ))}
        </div>
        <h2 className="mt-16 text-xl font-bold">Frequently asked questions</h2>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {FAQS.map(([q, a]) => (
            <div key={q} className="rounded-2xl border border-border bg-card p-5"><h3 className="font-semibold">{q}</h3><p className="mt-1 text-sm text-muted-foreground">{a}</p></div>
          ))}
        </div>
      </section>
    </div>
  );
}

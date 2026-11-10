import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/AppShell";
import { PasswordInput } from "@/components/PasswordInput";

// Captured as early as possible: the auth client clears the link details from the address bar once it reads them.
const initialHash = typeof window !== "undefined" ? window.location.hash : "";
const initialSearch = typeof window !== "undefined" ? window.location.search : "";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Reset password — VerifyNumber Hub" },
      { name: "description", content: "Choose a new password for your VerifyNumber Hub account." },
      { property: "og:title", content: "Reset password — VerifyNumber Hub" },
      { property: "og:description", content: "Choose a new password for your account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPage,
});

type Status = "checking" | "ready" | "invalid" | "missing" | "done";

function ResetPage() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status>("checking");
  const [linkError, setLinkError] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    const hash = new URLSearchParams((window.location.hash || initialHash).replace(/^#/, ""));
    const query = new URLSearchParams(window.location.search || initialSearch);
    const isRecovery = hash.get("type") === "recovery" || query.get("type") === "recovery";
    const err = hash.get("error_description") || query.get("error_description");

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY" && session) setStatus((s) => (s === "done" ? s : "ready"));
    });

    if (err) {
      const msg = err.replace(/\+/g, " ").trim();
      setLinkError(/[.!?]$/.test(msg) ? msg : `${msg}.`);
      setStatus("invalid");
    } else {
      supabase.auth.getSession().then(({ data: { session } }) => {
        if (!active) return;
        setStatus((s) => (s !== "checking" ? s : session && isRecovery ? "ready" : isRecovery ? "invalid" : "missing"));
      });
    }
    return () => { active = false; data.subscription.unsubscribe(); };
  }, []);

  const mismatch = pw2.length > 0 && pw !== pw2;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 6) { toast.error("Password must be at least 6 characters."); return; }
    if (pw !== pw2) { toast.error("Passwords don't match."); return; }
    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password: pw });
    setLoading(false);
    if (error) {
      const m = error.message.toLowerCase();
      if (m.includes("session")) { setStatus("invalid"); setLinkError("This reset link has expired."); return; }
      if (m.includes("different from the old")) { toast.error("Choose a password you haven't used before."); return; }
      toast.error(error.message);
      return;
    }
    setStatus("done");
    toast.success("Password updated.");
    setTimeout(() => navigate({ to: "/dashboard" }), 1200);
  }

  return (
    <div className="grid min-h-screen place-items-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-glow">
          <h1 className="text-xl font-bold">Set a new password</h1>
          {status === "checking" && (
            <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Checking your reset link…</p>
          )}
          {(status === "invalid" || status === "missing") && (
            <div className="mt-3 space-y-4">
              <p className="text-sm text-muted-foreground">
                {status === "invalid"
                  ? `${linkError || "This reset link is invalid or has expired."} Reset links work once and expire after a short time.`
                  : "Open this page from the reset link we emailed you."}
              </p>
              <Button asChild variant="hero" className="w-full"><Link to="/auth" search={{ mode: "forgot" }}>Request a new reset link</Link></Button>
              <Link to="/auth" className="block text-center text-sm text-muted-foreground hover:text-foreground">Back to sign in</Link>
            </div>
          )}
          {status === "ready" && (
            <form onSubmit={submit} className="mt-5 space-y-4">
              <div className="space-y-1.5"><Label htmlFor="new-pw">New password</Label><PasswordInput id="new-pw" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required minLength={6} maxLength={72} /></div>
              <div className="space-y-1.5">
                <Label htmlFor="new-pw2">Confirm password</Label>
                <PasswordInput id="new-pw2" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required minLength={6} maxLength={72} aria-invalid={mismatch} />
                {mismatch && <p className="text-xs text-destructive">Passwords don't match.</p>}
              </div>
              <Button type="submit" variant="hero" className="w-full" disabled={loading || mismatch}>{loading && <Loader2 className="animate-spin" />} Update password</Button>
            </form>
          )}
          {status === "done" && (
            <p className="mt-4 flex items-center gap-2 text-sm text-success"><CheckCircle2 className="h-4 w-4" /> Password updated. Taking you to your dashboard…</p>
          )}
        </div>
      </div>
    </div>
  );
}

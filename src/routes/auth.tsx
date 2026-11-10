import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2, MailCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/AppShell";
import { PasswordInput } from "@/components/PasswordInput";

type Mode = "in" | "up" | "forgot";

export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { mode?: Mode } => {
    const m = s["mode"];
    return m === "up" || m === "forgot" || m === "in" ? { mode: m } : {};
  },
  head: () => ({
    meta: [
      { title: "Sign in — VerifyNumber Hub" },
      { name: "description", content: "Sign in or create your VerifyNumber Hub account." },
      { property: "og:title", content: "Sign in — VerifyNumber Hub" },
      { property: "og:description", content: "Access your wallet and virtual numbers." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [mode, setModeState] = useState<Mode>(search.mode ?? "in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState<null | "reset" | "confirm">(null);

  useEffect(() => { if (search.mode) setModeState(search.mode); }, [search.mode]);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => { if (data.user) navigate({ to: "/dashboard" }); });
    const { data } = supabase.auth.onAuthStateChange((e, s) => { if (e === "SIGNED_IN" && s) navigate({ to: "/dashboard" }); });
    return () => data.subscription.unsubscribe();
  }, [navigate]);

  function setMode(m: Mode) {
    setModeState(m);
    setSent(null);
    setPassword("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + "/reset-password" });
        if (error) throw error;
        setSent("reset");
      } else if (mode === "up") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password, options: { emailRedirectTo: window.location.origin + "/dashboard", data: { full_name: name.trim() } },
        });
        if (error) throw error;
        if (data.user && data.user.identities?.length === 0) {
          toast.error("An account with this email already exists. Please sign in.");
          setMode("in");
          return;
        }
        if (!data.session) setSent("confirm");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        navigate({ to: "/dashboard" });
      }
    } catch (err) {
      toast.error(friendlyAuthError((err as Error).message));
    } finally {
      setLoading(false);
    }
  }

  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin + "/auth" });
    if (r.error) { toast.error(r.error.message ?? "Google sign-in failed"); return; }
    if (r.redirected) return;
    navigate({ to: "/dashboard" });
  }

  const title = mode === "in" ? "Welcome back" : mode === "up" ? "Create account" : "Reset password";

  return (
    <div className="grid min-h-screen place-items-center px-4 py-8">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center"><Logo /></div>
        <div className="rounded-2xl border border-border bg-card p-6 shadow-glow">
          {sent ? (
            <div className="text-center" role="status">
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary/15 text-primary"><MailCheck className="h-6 w-6" /></span>
              <h1 className="mt-4 text-xl font-bold">Check your email</h1>
              <p className="mt-2 text-sm text-muted-foreground">
                {sent === "reset"
                  ? <>If an account exists for <span className="break-all font-semibold text-foreground">{email.trim()}</span>, we've sent a link to reset your password. It may take a minute to arrive — check your spam folder too.</>
                  : <>We sent a confirmation link to <span className="break-all font-semibold text-foreground">{email.trim()}</span>. Open it to activate your account.</>}
              </p>
              <Button variant="outline" className="mt-6 w-full" onClick={() => setMode("in")}>Back to sign in</Button>
              {sent === "reset" && (
                <button type="button" className="mt-3 text-sm text-muted-foreground hover:text-foreground" onClick={() => setSent(null)}>Use a different email</button>
              )}
            </div>
          ) : (
            <>
              <h1 className="text-xl font-bold">{title}</h1>
              {mode === "forgot" && <p className="mt-2 text-sm text-muted-foreground">Enter your account email and we'll send you a link to set a new password.</p>}
              {mode !== "forgot" && <>
                <Button variant="outline" className="mt-5 w-full" onClick={google}>Continue with Google</Button>
                <div className="my-5 flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or<span className="h-px flex-1 bg-border" /></div>
              </>}
              <form onSubmit={submit} className={mode === "forgot" ? "mt-5 space-y-4" : "space-y-4"}>
                {mode === "up" && (
                  <div className="space-y-1.5"><Label htmlFor="auth-name">Full name</Label><Input id="auth-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} /></div>
                )}
                <div className="space-y-1.5"><Label htmlFor="auth-email">Email</Label><Input id="auth-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required maxLength={255} /></div>
                {mode !== "forgot" && (
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-password">Password</Label>
                    <PasswordInput id="auth-password" autoComplete={mode === "up" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} maxLength={72} />
                    {mode === "in" && <div className="pt-1 text-right"><button type="button" onClick={() => setMode("forgot")} className="text-xs font-medium text-primary hover:underline">Forgot Password?</button></div>}
                    {mode === "up" && <p className="text-xs text-muted-foreground">At least 6 characters.</p>}
                  </div>
                )}
                <Button type="submit" variant="hero" className="w-full" disabled={loading}>
                  {loading && <Loader2 className="animate-spin" />} {mode === "in" ? "Sign in" : mode === "up" ? "Sign up" : "Send reset link"}
                </Button>
              </form>
              <button type="button" className="mt-4 w-full text-center text-sm text-muted-foreground hover:text-foreground" onClick={() => setMode(mode === "in" ? "up" : "in")}>
                {mode === "in" ? "No account? Sign up" : mode === "up" ? "Have an account? Sign in" : "Back to sign in"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function friendlyAuthError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Wrong email or password.";
  if (m.includes("email not confirmed")) return "Please confirm your email first — check your inbox for the link.";
  if (m.includes("rate limit") || m.includes("for security purposes")) return "Too many attempts. Please wait a minute and try again.";
  if (m.includes("user already registered")) return "An account with this email already exists. Please sign in.";
  return message;
}

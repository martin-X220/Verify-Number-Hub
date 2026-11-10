import { useEffect, useRef, useState } from "react";
import { useBlocker } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { needsRulesAcceptance, RULES_COUNTDOWN_SECONDS, RULES_VERSION, type RulesProfile } from "@/lib/rules";

const RULES: { title: string; body: React.ReactNode }[] = [
  { title: "Lawful Use & Restrictions", body: "I agree to use numbers for legal purposes only. Using the service for fraud, accessing government portals, or banking systems is strictly prohibited." },
  { title: "Transparency & Responsibility", body: "I accept full personal responsibility for my actions. The service is transparent: network, device, and usage data are stored for security purposes and may be disclosed to authorities upon an official legal request." },
  {
    title: "ToS & Age Requirements",
    body: (
      <>
        I am at least 18 years old. I understand that numbers are for one-time use and I fully agree to the{" "}
        <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline decoration-sheet-muted underline-offset-2 hover:decoration-current">Terms of Service</a>
        , including the disclaimer regarding account bans by third-party platforms (WhatsApp, Telegram, etc.).
      </>
    ),
  },
];

type AccountCache = { profile?: (RulesProfile & Record<string, unknown>) | null } & Record<string, unknown>;

export function RulesGate({ profile, onSignOut }: { profile: RulesProfile; onSignOut: () => void }) {
  const needed = needsRulesAcceptance(profile);
  const [left, setLeft] = useState(RULES_COUNTDOWN_SECONDS);
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();
  const dialogRef = useRef<HTMLDivElement>(null);

  // Block every in-app navigation (links, back/forward) until accepted. Leaving for the sign-in page is
  // only allowed once the user has actually signed out (via "Sign out" or an account suspension).
  useBlocker({
    shouldBlockFn: async ({ next }) => {
      if (!needed) return false;
      if (next.pathname !== "/auth") return true;
      const { data } = await supabase.auth.getSession();
      return !!data.session;
    },
    enableBeforeUnload: false,
    disabled: !needed,
  });

  useEffect(() => {
    if (!needed || left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [needed, left]);

  useEffect(() => {
    if (!needed) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    const swallowEscape = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); } };
    window.addEventListener("keydown", swallowEscape, true);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", swallowEscape, true); };
  }, [needed]);

  if (!needed) return null;

  async function accept() {
    if (left > 0 || saving) return;
    setSaving(true);
    const { error } = await supabase.rpc("accept_rules", { _version: RULES_VERSION });
    if (error) {
      setSaving(false);
      toast.error("We couldn't save your acceptance. Check your connection and try again.");
      return;
    }
    qc.setQueryData<AccountCache | null>(["account"], (old) =>
      old?.profile ? { ...old, profile: { ...old.profile, has_accepted_rules: true, accepted_rules_version: RULES_VERSION } } : old,
    );
    await qc.invalidateQueries({ queryKey: ["account"] });
    setSaving(false);
  }

  const ready = left <= 0;

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-background/75 backdrop-blur-md">
      <div className="flex min-h-full items-center justify-center p-4">
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="rules-title"
          aria-describedby="rules-sub"
          className="w-full max-w-md rounded-[1.75rem] bg-sheet p-6 text-sheet-foreground shadow-2xl outline-none sm:p-8"
        >
          <h2 id="rules-title" className="text-center text-2xl font-bold">Verify Number Hub Rules</h2>
          <p id="rules-sub" className="mt-2 text-center text-sm text-sheet-muted">Please review and confirm to continue</p>
          <ul className="mt-6 space-y-5">
            {RULES.map((r) => (
              <li key={r.title} className="flex gap-3">
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-rules text-primary-foreground" aria-hidden="true">
                  <Check className="h-4 w-4" strokeWidth={3} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold leading-snug">{r.title}</h3>
                  <p className="mt-1 text-[0.95rem] leading-relaxed">{r.body}</p>
                </div>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={accept}
            disabled={!ready || saving}
            aria-live="polite"
            className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-rules py-3.5 text-base font-semibold text-primary-foreground transition-opacity disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {!ready ? `Continue in ${left}` : saving ? "Saving..." : "I Accept & Continue"}
          </button>
          <p className="mt-4 text-center text-xs text-sheet-muted">
            Don't agree?{" "}
            <button type="button" onClick={onSignOut} className="font-semibold underline underline-offset-2 hover:text-sheet-foreground">Sign out</button>
          </p>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

/** Bump this to make every user accept the rules again. */
export const RULES_VERSION = 1;

const RULES = [
  { title: "Lawful Use & Restrictions", body: "I agree to use numbers for legal purposes only. Using the service for fraud, accessing government portals, or banking systems is strictly prohibited." },
  { title: "Transparency & Responsibility", body: "I accept full personal responsibility for my actions. The service is transparent: network, device, and usage data are stored for security purposes and may be disclosed to authorities upon an official legal request." },
  { title: "ToS & Age Requirements", body: "I am at least 18 years old. I understand that numbers are for one-time use and I fully agree to the Terms of Service, including the disclaimer regarding account bans by third-party platforms (WhatsApp, Telegram, etc.)." },
];

type P = { has_accepted_rules?: boolean | null; accepted_rules_version?: number | null };

export function RulesGate({ profile }: { profile: P }) {
  const needed = !profile.has_accepted_rules || (profile.accepted_rules_version ?? 0) < RULES_VERSION;
  const [left, setLeft] = useState(7);
  const [saving, setSaving] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    if (!needed || left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [needed, left]);

  useEffect(() => {
    if (!needed) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const block = () => history.pushState(null, "", location.href);
    block();
    window.addEventListener("popstate", block);
    return () => { document.body.style.overflow = prev; window.removeEventListener("popstate", block); };
  }, [needed]);

  if (!needed) return null;

  async function accept() {
    setSaving(true);
    const { error } = await supabase.rpc("accept_rules", { _version: RULES_VERSION });
    setSaving(false);
    if (error) { toast.error("Could not save. Please try again."); return; }
    await qc.invalidateQueries({ queryKey: ["account"] });
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="rules-title" className="fixed inset-0 z-[100] grid place-items-center overflow-y-auto bg-background/70 p-4 backdrop-blur-md">
      <div className="w-full max-w-md rounded-[1.75rem] bg-sheet p-6 text-sheet-foreground shadow-2xl sm:p-8">
        <h2 id="rules-title" className="text-center text-2xl font-bold">Verify Number Hub Rules</h2>
        <p className="mt-2 text-center text-sm text-sheet-muted">Please review and confirm to continue</p>
        <ul className="mt-6 space-y-5">
          {RULES.map((r) => (
            <li key={r.title} className="flex gap-3">
              <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-rules text-primary-foreground"><Check className="h-4 w-4" strokeWidth={3} /></span>
              <div><h3 className="font-bold">{r.title}</h3><p className="mt-1 text-sm leading-relaxed">{r.body}</p></div>
            </li>
          ))}
        </ul>
        <button onClick={accept} disabled={left > 0 || saving} className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-rules py-3.5 text-base font-semibold text-primary-foreground transition-opacity disabled:opacity-60">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {left > 0 ? `Continue in ${left}` : "I Accept & Continue"}
        </button>
      </div>
    </div>
  );
}

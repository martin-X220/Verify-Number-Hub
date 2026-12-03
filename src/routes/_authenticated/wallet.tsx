import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { initDeposit } from "@/lib/payments.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { TxList } from "@/components/TxList";
import { DepositHelp } from "@/components/DepositHelp";

function newPaystackReference() {
  const alphabet = "abcdefghijklmnopqrstuvwxyz0123456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const suffix = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  return `VNH_${Date.now()}_${suffix}`;
}

export const Route = createFileRoute("/_authenticated/wallet")({
  head: () => ({ meta: [{ title: "Wallet — Verify Number Hub" }, { name: "description", content: "Deposit funds and view transactions." }, { property: "og:title", content: "Wallet — Verify Number Hub" }, { property: "og:description", content: "Deposit funds and view transactions." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: WalletPage,
  validateSearch: (search: Record<string, unknown>): { ref?: string } => typeof search["ref"] === "string" ? { ref: search["ref"] } : {},
});

function WalletPage() {
  const [amount, setAmount] = useState("1000");
  const [busy, setBusy] = useState<string | null>(null);
  const start = useServerFn(initDeposit);
  const qc = useQueryClient();
  const { ref } = Route.useSearch();
  const checked = useRef<string | null>(null);
  const [verification, setVerification] = useState<{ success: boolean; message: string } | null>(null);
  useEffect(() => {
    const reference = ref ?? (typeof window !== "undefined" ? window.localStorage.getItem("pending_paystack_reference") ?? undefined : undefined);
    if (!reference || !/^(?:VNH_\d+_[a-z0-9]{8}|PSK_[a-f0-9-]{36})$/i.test(reference) || checked.current === reference) return;
    checked.current = reference;
    setBusy("verification");
    void supabase.functions.invoke<{ ok: boolean; error?: string; credited_count?: number; status?: string }>("paystack-webhook", { body: { action: "verify", reference } })
      .then(({ data, error }) => {
        if (error) throw error;
        if (!data?.ok) throw new Error(data?.error || "Payment verification is still pending.");
        setVerification({ success: true, message: "Wallet updated." });
        toast.success("Wallet updated");
        if (typeof window !== "undefined") window.localStorage.removeItem("pending_paystack_reference");
        void qc.invalidateQueries();
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Payment verification is still pending. Please refresh your balance shortly.";
        setVerification({ success: false, message });
      })
      .finally(() => setBusy(null));
  }, [ref, qc]);
  const txs = useQuery({
    queryKey: ["txs", "all"],
    queryFn: async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Unauthorized");
      const { data, error } = await supabase.from("wallet_transactions").select("*").eq("user_id", userData.user.id).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return data;
    },
  });

  const tooMuch = Number(amount) > 1_000_000;
  const invalid = Number(amount) < 100 || tooMuch;
  async function pay(provider: "paystack" | "flutterwave") {
    setBusy(provider);
    try {
      const reference = provider === "paystack" ? newPaystackReference() : undefined;
      const r = await start({ data: { provider, amount: Number(amount), origin: window.location.origin, ...(reference ? { reference } : {}) } });
      if (provider === "paystack") window.localStorage.setItem("pending_paystack_reference", r.reference);
      window.location.href = r.url;
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title="Wallet" sub="Your balance is credited once the payment provider confirms the payment." />
      {busy === "verification" && <p role="status" className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Verifying payment…</p>}
      {verification && <p role="status" className={verification.success ? "text-success" : "text-destructive"}>{verification.message}</p>}
      <div className="rounded-2xl border border-border bg-card p-5">
        <label className="text-sm text-muted-foreground">Amount (₦, min 100, max 1,000,000)</label>
        <Input type="number" min={100} max={1000000} value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-2" />
        {tooMuch && <p className="mt-1 text-xs text-muted-foreground">Max deposit is ₦1,000,000</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="hero" disabled={!!busy || invalid} onClick={() => pay("paystack")}>{busy === "paystack" && <Loader2 className="animate-spin" />} Pay with Paystack</Button>
          <Button variant="success" disabled={!!busy || invalid} onClick={() => pay("flutterwave")}>{busy === "flutterwave" && <Loader2 className="animate-spin" />} Pay with Flutterwave</Button>
        </div>
      </div>
      <TxList txs={txs.data} loading={txs.isLoading} />
      <DepositHelp />
    </div>
  );
}

import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { initDeposit, verifyPaystackDeposit } from "@/lib/payments.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { TxList } from "@/components/TxList";

export const Route = createFileRoute("/_authenticated/wallet")({
  head: () => ({ meta: [{ title: "Wallet — VerifyNumber Hub" }, { name: "description", content: "Deposit funds and view transactions." }, { property: "og:title", content: "Wallet — VerifyNumber Hub" }, { property: "og:description", content: "Deposit funds and view transactions." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: WalletPage,
});

function WalletPage() {
  const [amount, setAmount] = useState("1000");
  const [busy, setBusy] = useState<string | null>(null);
  const start = useServerFn(initDeposit);
  const verify = useServerFn(verifyPaystackDeposit);
  const qc = useQueryClient();
  const checked = useRef<string | null>(null);
  const numericAmount = Number(amount);
  const validAmount = Number.isFinite(numericAmount) && numericAmount >= 100 && numericAmount <= 1_000_000 && Math.abs(numericAmount * 100 - Math.round(numericAmount * 100)) < 0.00001;

  async function confirm(reference: string) {
    try {
      const result = await verify({ data: { reference } });
      await Promise.all([qc.invalidateQueries({ queryKey: ["account"] }), qc.invalidateQueries({ queryKey: ["txs"] })]);
      toast.success(result.credited ? "Payment verified. Wallet credited." : "Payment already credited.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally { setBusy(null); }
  }

  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (!ref?.startsWith("PSK_") || checked.current === ref) return;
    checked.current = ref;
    setBusy("paystack");
    void confirm(ref);
  }, [verify, qc]);
  const txs = useQuery({
    queryKey: ["txs", "all"],
    queryFn: async () => (await supabase.from("wallet_transactions").select("*").order("created_at", { ascending: false }).limit(100)).data,
  });

  async function pay(provider: "paystack" | "flutterwave") {
    if (!validAmount) return;
    setBusy(provider);
    try {
      const r = await start({ data: { provider, amount: Number(amount), origin: window.location.origin } });
      if (provider === "paystack" && "accessCode" in r && typeof r.accessCode === "string") {
        const { default: PaystackPop } = await import("@paystack/inline-js");
        new PaystackPop().resumeTransaction(r.accessCode, {
          onSuccess: () => { void confirm(r.reference); },
          onCancel: () => { setBusy(null); toast.info("Payment window closed"); },
          onError: () => { setBusy(null); toast.error("Could not open Paystack checkout"); },
        });
        return;
      }
      window.location.href = r.url;
    } catch (e) {
      toast.error((e as Error).message);
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title="Wallet" sub="Your balance is credited once the payment provider confirms the payment." />
      <div className="rounded-2xl border border-border bg-card p-5">
        <label className="text-sm text-muted-foreground">Amount (₦, min 100)</label>
        <Input aria-label="Deposit amount" type="number" min={100} max={1_000_000} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-2" />
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="hero" disabled={!!busy || !validAmount} onClick={() => pay("paystack")}>{busy === "paystack" && <Loader2 className="animate-spin" />} Pay with Paystack</Button>
          <Button variant="success" disabled={!!busy || !validAmount} onClick={() => pay("flutterwave")}>{busy === "flutterwave" && <Loader2 className="animate-spin" />} Pay with Flutterwave</Button>
        </div>
      </div>
      <TxList txs={txs.data} loading={txs.isLoading} />
    </div>
  );
}

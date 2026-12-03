import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { requireAdminPage } from "@/lib/admin-guard";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/AppShell";
import { errMsg } from "@/lib/format";

type ReconcileResult = {
  credited_count: number;
  already_credited_count: number;
  list: Array<{ reference: string; status: string }>;
};

export const Route = createFileRoute("/_authenticated/admin_/deposits")({
  beforeLoad: requireAdminPage,
  component: AdminDepositsPage,
});

function AdminDepositsPage() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReconcileResult | null>(null);

  async function reconcile() {
    if (busy) return;
    setBusy(true);
    setResult(null);
    try {
      const { data, error } = await supabase.functions.invoke<ReconcileResult>("reconcile-deposits", { body: {} });
      if (error) throw error;
      if (!data) throw new Error("No reconciliation result was returned.");
      setResult(data);
    } catch (error) {
      console.error("Paystack deposit reconciliation failed", error);
      window.alert(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageTitle title="Deposits" sub="Reconcile successful Paystack payments that have not yet been credited." />
      <Button variant="hero" disabled={busy} onClick={() => void reconcile()}>
        {busy ? "Reconciling…" : "Reconcile Old Paystack Payments"}
      </Button>
      {result && (
        <section aria-live="polite" className="space-y-3 rounded-xl border border-border bg-card p-4">
          <p role="status">Credited {result.credited_count} users. Already credited: {result.already_credited_count}.</p>
          {result.list.length > 0 && (
            <ul className="max-h-72 space-y-1 overflow-auto text-sm text-muted-foreground">
              {result.list.map((item) => <li key={item.reference} className="break-all font-mono">{item.reference}: {item.status}</li>)}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

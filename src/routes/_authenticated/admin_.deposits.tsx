import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { requireAdminPage } from "@/lib/admin-guard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";

type ReconcileResult = {
  ok: boolean;
  error?: string;
  credited_count: number;
  already_credited_count?: number;
  list?: Array<{ reference: string; status: string }>;
  status?: string;
};

export const Route = createFileRoute("/_authenticated/admin_/deposits")({
  beforeLoad: requireAdminPage,
  component: AdminDepositsPage,
});

async function errorText(error: unknown): Promise<string> {
  const fallback = error instanceof Error ? error.message : String(error);
  if (!error || typeof error !== "object" || !("context" in error)) return fallback;
  const response = (error as { context?: unknown }).context;
  if (!(response instanceof Response)) return fallback;
  try {
    const body = await response.clone().json() as { error?: string };
    return body.error || fallback;
  } catch { return fallback; }
}

function AdminDepositsPage() {
  const [busy, setBusy] = useState(false);
  const [manualBusy, setManualBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [email, setEmail] = useState("");
  const [amount, setAmount] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [result, setResult] = useState<ReconcileResult | null>(null);

  async function invokeAction(action: "reconcile" | "manual_credit", values: Record<string, unknown> = {}) {
    const { data, error } = await supabase.functions.invoke<ReconcileResult>("paystack-webhook", { body: { action, ...values } });
    if (error) throw new Error(await errorText(error));
    if (!data) throw new Error("The payment function returned no response.");
    if (!data.ok) throw new Error(data.error || "The payment function could not complete the request.");
    return data;
  }

  async function reconcile() {
    if (busy || manualBusy) return;
    setBusy(true);
    setErrorMessage(null);
    setResult(null);
    try { setResult(await invokeAction("reconcile")); }
    catch (error) {
      console.error("Paystack deposit reconciliation failed", error);
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally { setBusy(false); }
  }

  async function manualCredit() {
    if (busy || manualBusy) return;
    setManualBusy(true);
    setErrorMessage(null);
    setResult(null);
    try {
      const response = await invokeAction("manual_credit", { reference: reference.trim(), email: email.trim(), amount: Number(amount) });
      setResult({ ok: true, credited_count: response.credited_count, already_credited_count: response.status === "already_credited" ? 1 : 0, list: response.status ? [{ reference: reference.trim(), status: response.status }] : [] });
    } catch (error) {
      console.error("Manual Paystack credit failed", error);
      setErrorMessage(error instanceof Error ? error.message : String(error));
    } finally { setManualBusy(false); }
  }

  return (
    <div className="space-y-6">
      <PageTitle title="Deposits" sub="Reconcile successful Paystack payments that have not yet been credited." />
      <Button variant="hero" disabled={busy || manualBusy} onClick={() => void reconcile()}>
        {busy ? "Reconciling…" : "Reconcile Old Paystack Payments"}
      </Button>
      <section className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="font-semibold">Manual Credit by Reference</h2>
        <Input aria-label="Paystack reference" placeholder="Paystack reference (PSK_…)" value={reference} onChange={(event) => setReference(event.target.value)} />
        <Input aria-label="User email" type="email" placeholder="User account email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <Input aria-label="Payment amount" type="number" min={100} max={1000000} placeholder="Amount paid (₦)" value={amount} onChange={(event) => setAmount(event.target.value)} />
        <Button variant="outline" disabled={busy || manualBusy || !reference || !email || !amount} onClick={() => void manualCredit()}>
          {manualBusy ? "Verifying…" : "Verify and Credit Payment"}
        </Button>
      </section>
      {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
      {result && (
        <section aria-live="polite" className="space-y-3 rounded-xl border border-border bg-card p-4">
          <p role="status">Credited {result.credited_count} payments. Already credited: {result.already_credited_count ?? 0}.</p>
          {!!result.list?.length && <ul className="max-h-72 space-y-1 overflow-auto text-sm text-muted-foreground">{result.list.map((item) => <li key={item.reference} className="break-all font-mono">{item.reference}: {item.status}</li>)}</ul>}
        </section>
      )}
    </div>
  );
}

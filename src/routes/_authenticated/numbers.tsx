import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Copy, CheckCircle2, RotateCcw, Loader2, Inbox } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/AppShell";
import { errMsg, flag, naira } from "@/lib/format";
import { useTestMode } from "@/components/TestModeProvider";
import { demoCode, dollars } from "@/lib/demo-numbers";
import { useServerFn } from "@tanstack/react-start";
import { pollSupplierCodes, cancelSupplierOrder } from "@/lib/fivesim.functions";

export const Route = createFileRoute("/_authenticated/numbers")({
  head: () => ({ meta: [{ title: "My Numbers — Verify Number Hub" }, { name: "description", content: "Your active numbers and OTP inbox." }, { property: "og:title", content: "My Numbers — Verify Number Hub" }, { property: "og:description", content: "Your active numbers and OTP inbox." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: NumbersPage,
});

function NumbersPage() {
  const test = useTestMode();
  const poll = useServerFn(pollSupplierCodes);
  const cancelSupplier = useServerFn(cancelSupplierOrder);
  const qc = useQueryClient();
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), test.enabled ? 100 : 1000); return () => clearInterval(t); }, [test.enabled]);

  const orders = useQuery({
    queryKey: ["orders", "active"],
    enabled: test.ready && !test.enabled,
    queryFn: async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Unauthorized");
      const { data, error } = await supabase.from("orders").select("*").eq("user_id", userData.user.id).eq("status", "active").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!test.ready || test.enabled) return;
    const ch = supabase
      .channel(`orders-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, (p) => {
        const row = p.new as { otp_code?: string | null };
        if (p.eventType === "UPDATE" && row?.otp_code) { toast.success(`OTP received: ${row.otp_code}`); navigator.clipboard?.writeText(row.otp_code).then(() => toast.success("Code auto-copied"), () => {}); }
        qc.invalidateQueries({ queryKey: ["orders"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [qc, test.ready, test.enabled]);

  const act = useMutation({
    mutationFn: async ({ id, kind }: { id: string; kind: "cancel" | "complete" }) => {
      if (test.enabled) { test.act(id, kind); return kind; }
      if (kind === "cancel") {
        const result = await cancelSupplier({ data: { orderId: id } });
        if (result.supplier) return kind;
      }
      const { error } = kind === "cancel" ? await supabase.rpc("cancel_order", { _order_id: id }) : await supabase.rpc("complete_order", { _order_id: id });
      if (error) throw error;
      return kind;
    },
    onSuccess: (k) => { toast.success(k === "cancel" ? "Refunded to your wallet" : "Marked completed"); qc.invalidateQueries(); },
    onError: (e) => toast.error(errMsg(e)),
  });

  const items = test.enabled ? test.orders.filter((order) => order.status === "active").map((order) => ({ ...order, otp_code: demoCode(order, now) })) : orders.data;
  useQuery({ queryKey: ["supplier-otp"], enabled: test.ready && !test.enabled && !!orders.data?.some((order) => !order.otp_code), queryFn: async () => { const result = await poll(); await qc.invalidateQueries({ queryKey: ["orders"] }); return result; }, refetchInterval: 5000, retry: false });

  return (
    <div>
      <PageTitle title="My numbers" sub="Keep this page open — codes appear automatically. No code in 15 minutes = automatic refund." />
      {!test.ready || (!test.enabled && orders.isLoading) ? (
        <div className="h-48 animate-pulse rounded-2xl bg-muted" />
      ) : !items?.length ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center">
          <p className="text-muted-foreground">No active numbers.</p>
          <Button asChild variant="hero" className="mt-4"><Link to="/store">Buy a number</Link></Button>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((o) => {
            const mins = (now - new Date(o.created_at).getTime()) / 60000;
            const left = Math.max(0, Math.ceil(15 * 60 - mins * 60));
            const canCancel = !o.otp_code && (test.enabled || mins * 60 >= 20);
            const busy = act.isPending && act.variables?.id === o.id;
            return (
              <div key={o.id} className="rounded-2xl border border-border bg-card p-5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold">{flag(o.country_code)} {test.enabled && "TEST · "}{o.platform}</span>
                  <span className="text-xs text-muted-foreground">{test.enabled ? dollars(Number(o.amount_paid)) : naira(o.amount_paid)}</span>
                </div>
                <p className="mt-3 font-mono text-2xl font-semibold">{o.phone_number}</p>
                <div className="mt-4 rounded-xl border border-border bg-background p-4">
                  <p className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground"><Inbox className="h-3.5 w-3.5" /> OTP inbox</p>
                  {o.otp_code ? (
                    <div className="mt-2 flex items-center gap-2">
                      <p className="break-all font-mono text-3xl font-bold tracking-widest text-success">{o.otp_code}</p>
                      <Button type="button" variant="outline" size="icon" aria-label="Copy OTP code" className="shrink-0" onClick={() => { const code = o.otp_code; if (!code) return; void navigator.clipboard.writeText(code).then(() => toast.success("Code copied"), () => toast.error("Could not copy code")); }}><Copy className="h-4 w-4" /></Button>
                    </div>
                  ) : (
                    <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Waiting for SMS code… <span className={`ml-auto font-mono font-bold ${left < 120 ? "text-destructive" : "text-success"}`}>{String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}</span></p>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(o.phone_number); toast.success("Number copied"); }}><Copy /> Copy number</Button>
                  {o.otp_code && <Button size="sm" variant="success" disabled={busy} onClick={() => act.mutate({ id: o.id, kind: "complete" })}><CheckCircle2 /> Mark completed</Button>}
                  {!o.otp_code && <Button size="sm" variant="outline" disabled={!canCancel || busy} title={canCancel ? "" : "Available 20 seconds after purchase"} onClick={() => act.mutate({ id: o.id, kind: "cancel" })}><RotateCcw /> Cancel & refund</Button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

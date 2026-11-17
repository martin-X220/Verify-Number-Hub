import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Plus, Smartphone, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { TxList } from "@/components/TxList";
import { naira } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Verify Number Hub" }, { name: "description", content: "Your wallet and active numbers." }, { property: "og:title", content: "Dashboard — Verify Number Hub" }, { property: "og:description", content: "Your wallet and active numbers." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { data: acct } = useAccount();
  const txs = useQuery({
    queryKey: ["txs", "recent"],
    queryFn: async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Unauthorized");
      const { data, error } = await supabase.from("wallet_transactions").select("*").eq("user_id", userData.user.id).order("created_at", { ascending: false }).limit(5);
      if (error) throw error;
      return data;
    },
  });
  const active = useQuery({
    queryKey: ["orders", "activeCount"],
    queryFn: async () => {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) throw new Error("Unauthorized");
      const { count, error } = await supabase.from("orders").select("id", { count: "exact", head: true }).eq("user_id", userData.user.id).eq("status", "active");
      if (error) throw error;
      return count ?? 0;
    },
  });

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-gradient-card p-6 shadow-glow md:p-8">
        <p className="text-sm text-foreground/70">Hi {acct?.profile?.full_name || "there"} · Wallet balance</p>
        <p className="mt-2 font-display text-4xl font-extrabold md:text-5xl">{naira(acct?.profile?.wallet_balance)}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild variant="success"><Link to="/wallet"><Plus /> Deposit</Link></Button>
          <Button asChild variant="secondary"><Link to="/store"><Store /> Buy number</Link></Button>
        </div>
      </div>
      <Link to="/numbers" className="flex items-center justify-between rounded-2xl border border-border bg-card p-5 hover:border-primary">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/15 text-primary"><Smartphone className="h-5 w-5" /></span>
          <div><p className="text-sm text-muted-foreground">Active numbers</p><p className="text-2xl font-bold">{active.data ?? "–"}</p></div>
        </div>
        <span className="text-sm text-primary">View →</span>
      </Link>
      <div>
        <h2 className="mb-3 text-lg font-semibold">Recent transactions</h2>
        <TxList txs={txs.data} loading={txs.isLoading} />
      </div>
    </div>
  );
}

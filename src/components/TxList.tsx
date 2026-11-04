import { Copy } from "lucide-react";
import { toast } from "sonner";
import { naira } from "@/lib/format";

type Tx = { id: string; type: string; amount: number; balance_after: number; reference: string; created_at: string };

export function TxList({ txs, loading }: { txs?: Tx[] | null | undefined; loading?: boolean | undefined }) {
  if (loading) return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-muted" />)}</div>;
  if (!txs?.length) return <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No transactions yet.</p>;
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-card">
      {txs.map((t) => {
        const credit = t.type === "deposit" || t.type === "refund";
        return (
          <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold capitalize">{t.type}</p>
              <p className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()}</p>
              <p className="flex min-w-0 items-start gap-1 text-xs text-muted-foreground">
                <span className="min-w-0 break-all font-mono">{t.reference}</span>
                <button type="button" aria-label="Copy reference" className="shrink-0 rounded p-0.5 hover:text-foreground" onClick={() => { navigator.clipboard.writeText(t.reference); toast.success("Reference copied"); }}>
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </p>
            </div>
            <div className="shrink-0 text-right">
              <p className={`whitespace-nowrap text-sm font-bold ${credit ? "text-success" : "text-foreground"}`}>{credit ? "+" : "−"}{naira(t.amount)}</p>
              <p className="whitespace-nowrap text-xs text-muted-foreground">Bal {naira(t.balance_after)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

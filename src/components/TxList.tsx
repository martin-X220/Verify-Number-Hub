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
          <li key={t.id} className="flex items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold capitalize">{t.type}</p>
              <p className="truncate text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()} · {t.reference}</p>
            </div>
            <div className="text-right">
              <p className={`text-sm font-bold ${credit ? "text-success" : "text-foreground"}`}>{credit ? "+" : "−"}{naira(t.amount)}</p>
              <p className="text-xs text-muted-foreground">Bal {naira(t.balance_after)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

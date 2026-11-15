import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAdminPage } from "@/lib/admin-guard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { errMsg, naira } from "@/lib/format";
import { adminDeleteUser, adminSetSuspended } from "@/lib/withdrawals.functions";

export const Route = createFileRoute("/_authenticated/admin_/users")({
  head: () => ({ meta: [{ title: "Users — Verify Number Hub Admin" }, { name: "description", content: "Manage registered users." }, { property: "og:title", content: "Users — Verify Number Hub Admin" }, { property: "og:description", content: "Manage registered users." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  beforeLoad: requireAdminPage,
  component: UsersPage,
});

function UsersPage() {
  const { data: acct, isLoading } = useAccount();
  const ok = !!acct?.isAdmin;
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const delFn = useServerFn(adminDeleteUser);
  const susFn = useServerFn(adminSetSuspended);
  const users = useQuery({ queryKey: ["admin", "users"], enabled: ok, queryFn: async () => (await supabase.rpc("admin_list_users")).data ?? [] });

  async function act(id: string, fn: () => Promise<unknown>, msg: string) {
    setBusy(id);
    try { await fn(); toast.success(msg); qc.invalidateQueries({ queryKey: ["admin"] }); } catch (e) { toast.error(errMsg(e)); }
    setBusy(null);
  }

  if (isLoading) return null;
  if (!ok) return <p className="text-muted-foreground">You don't have access to this page.</p>;
  const s = q.trim().toLowerCase();
  const list = (users.data ?? []).filter((u) => !s || [u.full_name, u.email, u.phone].some((v) => v?.toLowerCase().includes(s)));

  return (
    <div className="min-w-0">
      <Link to="/admin" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Admin</Link>
      <PageTitle title="User Management" sub={`${users.data?.length ?? 0} registered users`} />
      <Input type="search" placeholder="Search users by name, email or phone..." value={q} onChange={(e) => setQ(e.target.value)} className="mb-4" />
      <div className="space-y-2">
        {list.map((u) => (
          <div key={u.id} className="rounded-xl border border-border bg-card p-3 text-sm">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <b className="block truncate">{u.full_name || "No name"} {u.suspended && <span className="ml-1 text-xs text-destructive">Suspended</span>}</b>
                <span className="block break-all text-xs text-muted-foreground">{u.email}</span>
              </div>
              <b className="shrink-0">{naira(u.wallet_balance)}</b>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{u.numbers_owned} numbers owned · Joined {new Date(u.created_at).toLocaleDateString()}</p>
            {u.id !== acct?.user.id && <div className="mt-2 flex gap-2">
              <Button size="sm" variant="outline" disabled={busy === u.id} onClick={() => act(u.id, () => susFn({ data: { id: u.id, suspended: !u.suspended } }), u.suspended ? "Access restored" : "User suspended")}>{u.suspended ? "Unblock" : "Block / Suspend"}</Button>
              <Button size="sm" variant="destructive" disabled={busy === u.id} onClick={() => { if (confirm(`Delete ${u.email ?? "this user"} and all their data? This cannot be undone.`)) void act(u.id, () => delFn({ data: { id: u.id } }), "User deleted"); }}>Delete</Button>
            </div>}
          </div>
        ))}
        {!list.length && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No users found.</p>}
      </div>
    </div>
  );
}

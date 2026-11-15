import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAdminPage } from "@/lib/admin-guard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { ChatHistory } from "@/components/SupportChat";

export const Route = createFileRoute("/_authenticated/admin_/support")({
  head: () => ({ meta: [{ title: "Support Inbox — Verify Number Hub" }, { name: "description", content: "Admin support inbox." }, { property: "og:title", content: "Support Inbox — Verify Number Hub" }, { property: "og:description", content: "Admin support inbox." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  beforeLoad: requireAdminPage,
  component: InboxPage,
});

function InboxPage() {
  const { data: acct, isLoading } = useAccount();
  const ok = !!acct?.isAdmin;
  const qc = useQueryClient();
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const inbox = useQuery({ queryKey: ["admin", "inbox"], enabled: ok, queryFn: async () => ((await supabase.rpc("admin_support_inbox")).data ?? []).sort((a, b) => b.last_at.localeCompare(a.last_at)) });
  const thread = useQuery({ queryKey: ["chats", "admin", sel], enabled: ok && !!sel, queryFn: async () => (await supabase.from("support_chats").select("*").eq("user_id", sel!).order("created_at")).data });
  useEffect(() => {
    const ch = supabase.channel(`inbox-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_chats" }, () => { qc.invalidateQueries({ queryKey: ["admin", "inbox"] }); qc.invalidateQueries({ queryKey: ["chats"] }); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [qc]);

  async function reply(e: FormEvent) {
    e.preventDefault();
    if (!msg.trim() || !sel) return;
    const { error } = await supabase.from("support_chats").insert({ user_id: sel, message: msg.trim(), sender: "admin", sender_name: "Support team" });
    if (error) return void toast.error(error.message);
    setMsg("");
    qc.invalidateQueries({ queryKey: ["chats"] });
    qc.invalidateQueries({ queryKey: ["admin", "inbox"] });
  }

  if (isLoading) return null;
  if (!ok) return <p className="text-muted-foreground">You don't have access to this page.</p>;
  const current = inbox.data?.find((u) => u.user_id === sel);

  return (
    <div className="min-w-0">
      <Link to="/admin" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Admin</Link>
      <PageTitle title="Support Inbox" />
      {!sel ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">
          {inbox.data?.map((u) => (
            <li key={u.user_id}>
              <button className="flex w-full min-w-0 items-start justify-between gap-3 px-4 py-3 text-left hover:bg-accent" onClick={() => setSel(u.user_id)}>
                <span className="min-w-0">
                  <b className="block truncate text-sm">{u.name || u.email || "User"}</b>
                  <span className="block truncate text-xs text-muted-foreground">{u.last_sender === "user" ? "" : u.last_sender === "ai" ? "AI: " : "You: "}{u.last_message}</span>
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{new Date(u.last_at).toLocaleString()}</span>
              </button>
            </li>
          ))}
          {!inbox.data?.length && <li className="p-6 text-center text-sm text-muted-foreground">No support messages yet.</li>}
        </ul>
      ) : (
        <div className="min-w-0">
          <div className="mb-3 flex items-center justify-between gap-2">
            <b className="min-w-0 truncate">{current?.name || current?.email || "User"}</b>
            <Button size="sm" variant="outline" onClick={() => setSel(null)}>All chats</Button>
          </div>
          <ChatHistory msgs={thread.data} mine="admin" empty="No messages." />
          <form onSubmit={reply} className="mt-3 flex min-w-0 gap-2">
            <Input className="min-w-0" value={msg} maxLength={2000} onChange={(e) => setMsg(e.target.value)} placeholder="Reply to user" />
            <Button variant="hero" className="shrink-0">Reply</Button>
          </form>
        </div>
      )}
    </div>
  );
}

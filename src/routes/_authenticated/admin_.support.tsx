import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAdminPage } from "@/lib/admin-guard";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowLeft, MessageSquarePlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { ChatHistory } from "@/components/SupportChat";
import { PageErrorBoundary } from "@/components/PageErrorBoundary";

const OUTREACH_FILTERS = [
  { key: "all", label: "All Users" }, { key: "bought_today", label: "Bought Today" },
  { key: "failed_purchase", label: "Failed Purchase" }, { key: "no_purchase_7d", label: "No Purchase in 7 Days" },
  { key: "has_active_number", label: "Has Active Number" }, { key: "has_refund", label: "Has Refund" },
] as const;
const QUICK_REPLIES = ["What number were you trying to buy?", "Did you get your OTP code?", "Want me to check stock for you now?"];
const FAILED_PURCHASE_MESSAGE = "Hi, we saw your purchase failed. Tell us what happened, we can help you get your number.";
type OutreachFilter = (typeof OUTREACH_FILTERS)[number]["key"];
type OutreachUser = { user_id: string; name: string | null; email: string | null; last_purchase_at: string | null; total_spent: number; has_active_number: boolean; has_failed_purchase: boolean; has_refund: boolean; status: string; online?: boolean; unread?: number };
type InboxUser = { user_id: string; name: string | null; email: string | null; last_message: string; last_sender: string; last_at: string };
type OutreachResult = { users: OutreachUser[]; rpcConnected: boolean };

async function loadOutreachUsers(filter: OutreachFilter, search: string): Promise<OutreachResult> {
  const filterMap = { all: "all", bought_today: "today", failed_purchase: "failed", no_purchase_7d: "inactive", has_active_number: "active", has_refund: "refund" };
  const { data, error } = await supabase.rpc("admin_outreach_users", { _filter: filterMap[filter], _search: search, _offset: 0 });
  if (error) throw new Error(error.message);
  const users: OutreachUser[] = (data ?? []).map((row) => ({ user_id: row.user_id, name: row.name, email: row.email, last_purchase_at: row.last_purchase, total_spent: Number(row.total_spent), has_active_number: row.last_status === "active", has_failed_purchase: row.last_status === "failed", has_refund: row.last_status === "refunded", status: row.last_status === "active" ? "active" : "inactive", online: row.online, unread: Number(row.unread) }));
  return { users, rpcConnected: true };
}

export const Route = createFileRoute("/_authenticated/admin_/support")({
  head: () => ({ meta: [{ title: "Support Inbox — Verify Number Hub" }, { name: "description", content: "Admin support inbox." }, { property: "og:title", content: "Support Inbox — Verify Number Hub" }, { property: "og:description", content: "Admin support inbox." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  beforeLoad: requireAdminPage,
  component: AdminSupportPage,
});

function AdminSupportPage() {
  return <PageErrorBoundary fallbackTitle="Support Inbox is temporarily unavailable"><InboxContent /></PageErrorBoundary>;
}

function InboxContent() {
  const { data: acct, isLoading } = useAccount();
  const ok = !!acct?.isAdmin;
  const qc = useQueryClient();
  const [view, setView] = useState<"inbox" | "users">("inbox");
  const [inboxFilter, setInboxFilter] = useState<"chats" | "needs_reply" | "messaged">("chats");
  const [userFilter, setUserFilter] = useState<OutreachFilter>("all");
  const [search, setSearch] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const inbox = useQuery({
    queryKey: ["admin", "inbox"], enabled: ok && view === "inbox", retry: false,
    queryFn: async () => {
      try {
        const client = supabase as unknown as { rpc: (name: string) => Promise<{ data: InboxUser[] | null; error: { message?: string } | null }> };
        const { data, error } = await client.rpc("admin_support_inbox");
        if (error) { console.warn("Support inbox RPC failed", error); return [] as InboxUser[]; }
        return (data ?? []).sort((a, b) => b.last_at.localeCompare(a.last_at));
      } catch (error) { console.warn("Support inbox unavailable", error); return [] as InboxUser[]; }
    },
  });
  const outreach = useQuery({ queryKey: ["admin", "outreach-users", search, userFilter], enabled: ok && view === "users", retry: false, queryFn: () => loadOutreachUsers(userFilter, search) });
  const thread = useQuery({
    queryKey: ["chats", "admin", sel], enabled: ok && !!sel, retry: false,
    queryFn: async () => {
      try { const { data, error } = await supabase.from("support_chats").select("*").eq("user_id", sel!).order("created_at"); if (error) throw error; return data ?? []; }
      catch (error) { console.warn("Support thread unavailable", error); return []; }
    },
  });
  useEffect(() => {
    try {
      const channel = supabase.channel(`inbox-${Math.random().toString(36).slice(2)}`).on("postgres_changes", { event: "INSERT", schema: "public", table: "support_chats" }, () => {
        void qc.invalidateQueries({ queryKey: ["admin", "inbox"] }); void qc.invalidateQueries({ queryKey: ["admin", "outreach-users"] }); void qc.invalidateQueries({ queryKey: ["chats"] });
      }).subscribe((status) => { if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.warn("Support realtime unavailable", status); });
      return () => { void supabase.removeChannel(channel).catch((error) => console.warn("Could not remove support channel", error)); };
    } catch (error) { console.warn("Support realtime unavailable", error); return undefined; }
  }, [qc]);

  async function sendMessage(text: string) {
    if (!text.trim() || !sel) return;
    try {
      const { error } = await supabase.from("support_chats").insert({ user_id: sel, message: text.trim(), sender: "admin", sender_name: "Admin" });
      if (error) throw error;
      setMsg(""); void qc.invalidateQueries({ queryKey: ["chats", "admin", sel] }); void qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (error) { console.warn("Admin support message failed", error); toast.error("Message could not be sent. Please try again."); }
  }
  async function reply(event: FormEvent) { event.preventDefault(); await sendMessage(msg); }

  async function broadcastFailed() {
    if (broadcastBusy) return;
    setBroadcastBusy(true);
    try {
      const { data, error } = await supabase.rpc("admin_broadcast_failed");
      if (error) throw error;
      toast.success(`Private messages sent to ${data ?? 0} users.`);
      void qc.invalidateQueries({ queryKey: ["admin"] });
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not send private messages."); }
    finally { setBroadcastBusy(false); }
  }

  if (isLoading) return null;
  if (!ok) return <p className="text-muted-foreground">You don't have access to this page.</p>;
  const inboxUser = inbox.data?.find((user) => user.user_id === sel);
  const selectedUser = outreach.data?.users.find((user) => user.user_id === sel);
  const currentName = selectedUser?.name || inboxUser?.name || selectedUser?.email || inboxUser?.email || "User";
  const users = outreach.data?.users ?? [];
  const inboxFiltered = (inbox.data ?? []).filter((user) => inboxFilter === "needs_reply" ? user.last_sender === "user" : inboxFilter === "messaged" ? user.last_sender === "admin" : true);

  return (
    <div className="min-w-0 space-y-4">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Admin</Link>
      <div className="flex min-w-0 items-center justify-between gap-3"><PageTitle title={view === "users" ? "Message Users" : "Support Inbox"} />{!sel && <Button type="button" size="sm" className="shrink-0 bg-[#FF6F61] text-white hover:bg-[#F25F52]" onClick={() => { setView(view === "inbox" ? "users" : "inbox"); setSearch(""); }}><MessageSquarePlus className="h-4 w-4" />{view === "inbox" ? "+ Message Users" : "Support Inbox"}</Button>}</div>
      {sel ? <div className="min-w-0 space-y-3">
        <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><b className="block truncate">{currentName}</b>{(selectedUser?.email || inboxUser?.email) && <span className="block truncate text-xs text-muted-foreground">{selectedUser?.email || inboxUser?.email}</span>}{selectedUser?.online && <span className="text-xs font-medium text-green-600">Online now</span>}{selectedUser?.last_purchase_at && <p className="mt-1 text-xs text-muted-foreground">Last purchase: {new Date(selectedUser.last_purchase_at).toLocaleString()}</p>}</div><Button size="sm" variant="outline" onClick={() => setSel(null)}>{view === "users" ? "Back to users" : "All chats"}</Button></div>
        <ChatHistory msgs={thread.data} mine="admin" empty="No messages." />
        <div className="flex flex-wrap gap-2">{QUICK_REPLIES.map((text) => <Button key={text} type="button" size="sm" variant="outline" onClick={() => void sendMessage(text)}>{text}</Button>)}</div>
        <form onSubmit={(event) => void reply(event)} className="flex min-w-0 gap-2"><Input className="min-w-0" value={msg} maxLength={2000} onChange={(event) => setMsg(event.target.value)} placeholder="Message user privately" /><Button variant="hero" className="shrink-0">Send</Button></form>
      </div> : view === "users" ? <section className="space-y-3">
        <p role="status" className={`text-xs font-medium ${outreach.data?.rpcConnected ? "text-green-600" : "text-orange-600"}`}>RPC: {outreach.data?.rpcConnected ? "Connected" : "Fallback mode"}</p>
        {!outreach.data?.rpcConnected && <p role="status" className="rounded-md border border-orange-300 bg-orange-50 p-2 text-sm text-orange-800">Showing users from direct query — RPC syncing...</p>}
        {outreach.error && <p role="alert" className="text-sm text-destructive">{outreach.error.message}</p>}
        <Button type="button" className="w-full bg-[#FF6F61] text-white hover:bg-[#F25F52]" disabled={broadcastBusy} onClick={() => void broadcastFailed()}>{broadcastBusy ? "Sending…" : "Message All With Failed Purchase"}</Button>
        <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or email" aria-label="Search users" />
        <div className="flex flex-wrap gap-2">{OUTREACH_FILTERS.map((filter) => <Button key={filter.key} type="button" size="sm" variant={userFilter === filter.key ? "hero" : "outline"} onClick={() => setUserFilter(filter.key)}>{filter.label}</Button>)}</div>
        <ul className="divide-y divide-border rounded-xl border border-border bg-card">{users.map((user) => <li key={user.user_id}><button type="button" className="flex w-full min-w-0 items-start justify-between gap-3 px-4 py-3 text-left hover:bg-accent" onClick={() => setSel(user.user_id)}><span className="min-w-0"><b className="block truncate text-sm">{user.name || user.email || "User"}</b><span className="block truncate text-xs text-muted-foreground">{user.email || "No email"}</span><span className="mt-1 block text-xs text-muted-foreground">Last purchase: {user.last_purchase_at ? new Date(user.last_purchase_at).toLocaleString() : "None"} · Spent ₦{Number(user.total_spent ?? 0).toLocaleString()}</span></span><span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground"><span className={`h-2.5 w-2.5 rounded-full ${user.status === "active" ? "bg-green-500" : "bg-gray-400"}`} />{user.unread ? <span className="rounded-full bg-[#FF6F61] px-2 py-0.5 font-bold text-white">{user.unread}</span> : null}</span></button></li>)}{!outreach.isLoading && !outreach.error && !users.length && <li className="p-6 text-center text-sm text-muted-foreground">No users match this filter.</li>}</ul>
      </section> : <section className="space-y-3"><div className="flex flex-wrap gap-2">{([{ key: "chats", label: "All Chats" }, { key: "needs_reply", label: "Needs Reply" }, { key: "messaged", label: "Users I Messaged" }] as const).map((filter) => <Button key={filter.key} type="button" size="sm" variant={inboxFilter === filter.key ? "hero" : "outline"} onClick={() => setInboxFilter(filter.key)}>{filter.label}</Button>)}</div><ul className="divide-y divide-border rounded-xl border border-border bg-card">{inboxFiltered.map((user) => <li key={user.user_id}><button type="button" className="flex w-full min-w-0 items-start justify-between gap-3 px-4 py-3 text-left hover:bg-accent" onClick={() => setSel(user.user_id)}><span className="min-w-0"><b className="block truncate text-sm">{user.name || user.email || "User"}</b><span className="block truncate text-xs text-muted-foreground">{user.last_sender === "user" ? "" : user.last_sender === "ai" ? "AI: " : "Admin: "}{user.last_message}</span></span><span className="shrink-0 text-xs text-muted-foreground">{new Date(user.last_at).toLocaleString()}</span></button></li>)}{!inbox.isLoading && !inbox.error && !inboxFiltered.length && <li className="p-6 text-center text-sm text-muted-foreground">No support messages yet.</li>}</ul></section>}
    </div>
  );
}

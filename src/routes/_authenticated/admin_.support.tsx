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

const OUTREACH_FILTERS = [
  { key: "all", label: "All Users" },
  { key: "today", label: "Bought Today" },
  { key: "failed", label: "Failed Purchase" },
  { key: "inactive", label: "No Purchase in 7 Days" },
  { key: "active", label: "Has Active Number" },
  { key: "refund", label: "Has Refund" },
] as const;
const QUICK_REPLIES = [
  "What number were you trying to buy?",
  "Did you get your OTP code?",
  "Want me to check stock for you now?",
];
type OutreachFilter = (typeof OUTREACH_FILTERS)[number]["key"];
type OutreachUser = {
  user_id: string;
  name: string | null;
  email: string | null;
  last_purchase: string | null;
  total_spent: number;
  online: boolean;
  unread: number;
  last_service: string | null;
  last_country: string | null;
  last_status: string | null;
  last_amount: number | null;
  has_messages: boolean;
  needs_reply: boolean;
};

export const Route = createFileRoute("/_authenticated/admin_/support")({
  head: () => ({ meta: [{ title: "Support Inbox — Verify Number Hub" }, { name: "description", content: "Admin support inbox." }, { property: "og:title", content: "Support Inbox — Verify Number Hub" }, { property: "og:description", content: "Admin support inbox." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  beforeLoad: requireAdminPage,
  component: InboxPage,
});

function InboxPage() {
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
    queryKey: ["admin", "inbox"],
    enabled: ok && view === "inbox",
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_support_inbox");
      if (error) throw error;
      return (data ?? []).sort((a, b) => b.last_at.localeCompare(a.last_at));
    },
  });
  const outreach = useQuery({
    queryKey: ["admin", "outreach-users", search, userFilter, inboxFilter],
    enabled: ok,
    queryFn: async () => {
      const filter = view === "users" ? userFilter : inboxFilter;
      const { data, error } = await supabase.rpc("admin_outreach_users", { _search: search, _filter: filter, _offset: 0 });
      if (error) throw error;
      return (data ?? []) as OutreachUser[];
    },
  });
  const thread = useQuery({
    queryKey: ["chats", "admin", sel],
    enabled: ok && !!sel,
    queryFn: async () => {
      const { data, error } = await supabase.from("support_chats").select("*").eq("user_id", sel!).order("created_at");
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    const ch = supabase.channel(`inbox-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_chats" }, () => {
        void qc.invalidateQueries({ queryKey: ["admin", "inbox"] });
        void qc.invalidateQueries({ queryKey: ["admin", "outreach-users"] });
        void qc.invalidateQueries({ queryKey: ["chats"] });
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [qc]);

  async function sendMessage(text: string) {
    if (!text.trim() || !sel) return;
    const { error } = await supabase.from("support_chats").insert({ user_id: sel, message: text.trim(), sender: "admin", sender_name: "Admin" });
    if (error) return void toast.error(error.message);
    setMsg("");
    void qc.invalidateQueries({ queryKey: ["chats", "admin", sel] });
    void qc.invalidateQueries({ queryKey: ["admin"] });
  }

  async function reply(e: FormEvent) {
    e.preventDefault();
    await sendMessage(msg);
  }

  async function broadcastFailed() {
    if (broadcastBusy) return;
    setBroadcastBusy(true);
    const { data, error } = await supabase.rpc("admin_broadcast_failed");
    setBroadcastBusy(false);
    if (error) return void toast.error(error.message);
    toast.success(`Private messages sent to ${data ?? 0} users.`);
    void qc.invalidateQueries({ queryKey: ["admin", "outreach-users"] });
    void qc.invalidateQueries({ queryKey: ["admin", "inbox"] });
  }

  if (isLoading) return null;
  if (!ok) return <p className="text-muted-foreground">You don't have access to this page.</p>;

  const inboxUser = inbox.data?.find((user) => user.user_id === sel);
  const selectedUser = outreach.data?.find((user) => user.user_id === sel);
  const currentName = selectedUser?.name || inboxUser?.name || selectedUser?.email || inboxUser?.email || "User";
  const users = outreach.data ?? [];
  const inboxUsers = inboxFilter === "chats" ? users.filter((user) => user.has_messages) : users;

  return (
    <div className="min-w-0 space-y-4">
      <Link to="/admin" className="inline-flex items-center gap-1 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4" /> Admin</Link>
      <div className="flex min-w-0 items-center justify-between gap-3">
        <PageTitle title={view === "users" ? "Message Users" : "Support Inbox"} />
        {!sel && <Button type="button" size="sm" className="shrink-0 bg-[#FF6F61] text-white hover:bg-[#F25F52]" onClick={() => { setView(view === "inbox" ? "users" : "inbox"); setSearch(""); }}><MessageSquarePlus className="h-4 w-4" />{view === "inbox" ? "+ Message Users" : "Support Inbox"}</Button>}
      </div>

      {sel ? (
        <div className="min-w-0 space-y-3">
          <div className="flex min-w-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <b className="block truncate">{currentName}</b>
              {(selectedUser?.email || inboxUser?.email) && <span className="block truncate text-xs text-muted-foreground">{selectedUser?.email || inboxUser?.email}</span>}
              {selectedUser?.online && <span className="text-xs font-medium text-green-600">Online now</span>}
              {selectedUser?.last_service && <p className="mt-1 text-xs text-muted-foreground">Last attempt: {selectedUser.last_service} {selectedUser.last_country} - {selectedUser.last_status || "Unknown"} - ₦{Number(selectedUser.last_amount ?? 0).toLocaleString()}</p>}
            </div>
            <Button size="sm" variant="outline" onClick={() => setSel(null)}>{view === "users" ? "Back to users" : "All chats"}</Button>
          </div>
          <ChatHistory msgs={thread.data} mine="admin" empty="No messages." />
          <div className="flex flex-wrap gap-2">
            {QUICK_REPLIES.map((text) => <Button key={text} type="button" size="sm" variant="outline" onClick={() => void sendMessage(text)}>{text}</Button>)}
          </div>
          <form onSubmit={(event) => void reply(event)} className="flex min-w-0 gap-2">
            <Input className="min-w-0" value={msg} maxLength={2000} onChange={(event) => setMsg(event.target.value)} placeholder="Message user privately" />
            <Button variant="hero" className="shrink-0">Send</Button>
          </form>
        </div>
      ) : view === "users" ? (
        <section className="space-y-3">
          <Button type="button" className="w-full bg-[#FF6F61] text-white hover:bg-[#F25F52]" disabled={broadcastBusy} onClick={() => void broadcastFailed()}>{broadcastBusy ? "Sending…" : "Message All With Failed Purchase"}</Button>
          <Input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name or email" aria-label="Search users" />
          <div className="flex flex-wrap gap-2">
            {OUTREACH_FILTERS.map((filter) => <Button key={filter.key} type="button" size="sm" variant={userFilter === filter.key ? "hero" : "outline"} onClick={() => setUserFilter(filter.key)}>{filter.label}</Button>)}
          </div>
          {outreach.error && <p role="alert" className="text-sm text-destructive">{outreach.error.message}</p>}
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {users.map((user) => <li key={user.user_id}>
              <button type="button" className="flex w-full min-w-0 items-start justify-between gap-3 px-4 py-3 text-left hover:bg-accent" onClick={() => setSel(user.user_id)}>
                <span className="min-w-0"><b className="block truncate text-sm">{user.name || user.email || "User"}</b><span className="block truncate text-xs text-muted-foreground">{user.email || "No email"}</span><span className="mt-1 block text-xs text-muted-foreground">Last purchase: {user.last_purchase ? new Date(user.last_purchase).toLocaleString() : "None"} · Spent ₦{Number(user.total_spent ?? 0).toLocaleString()}</span></span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground"><span className={`h-2.5 w-2.5 rounded-full ${user.online ? "bg-green-500" : "bg-gray-400"}`} />{user.unread > 0 && <span className="rounded-full bg-[#FF6F61] px-2 py-0.5 font-bold text-white">{user.unread}</span>}</span>
              </button>
            </li>)}
            {!outreach.isLoading && !users.length && <li className="p-6 text-center text-sm text-muted-foreground">No users match this filter.</li>}
          </ul>
        </section>
      ) : (
        <section className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {([{ key: "chats", label: "All Chats" }, { key: "needs_reply", label: "Needs Reply" }, { key: "messaged", label: "Users I Messaged" }] as const).map((filter) => <Button key={filter.key} type="button" size="sm" variant={inboxFilter === filter.key ? "hero" : "outline"} onClick={() => setInboxFilter(filter.key)}>{filter.label}</Button>)}
          </div>
          {inbox.error && <p role="alert" className="text-sm text-destructive">{inbox.error.message}</p>}
          <ul className="divide-y divide-border rounded-xl border border-border bg-card">
            {inbox.data?.filter((user) => inboxUsers.some((candidate) => candidate.user_id === user.user_id)).map((user) => {
              const outreachUser = users.find((candidate) => candidate.user_id === user.user_id);
              return <li key={user.user_id}>
                <button type="button" className="flex w-full min-w-0 items-start justify-between gap-3 px-4 py-3 text-left hover:bg-accent" onClick={() => setSel(user.user_id)}>
                  <span className="min-w-0"><b className="block truncate text-sm">{user.name || user.email || "User"}</b><span className="block truncate text-xs text-muted-foreground">{user.last_sender === "user" ? "" : user.last_sender === "ai" ? "AI: " : "Admin: "}{user.last_message}</span></span>
                  <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">{outreachUser?.unread ? <span className="rounded-full bg-[#FF6F61] px-2 py-0.5 font-bold text-white">{outreachUser.unread}</span> : null}{new Date(user.last_at).toLocaleString()}</span>
                </button>
              </li>;
            })}
            {!inbox.isLoading && !inbox.data?.length && <li className="p-6 text-center text-sm text-muted-foreground">No support messages yet.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}

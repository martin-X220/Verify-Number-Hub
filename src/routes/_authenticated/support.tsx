import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";
import { ChatHistory } from "@/components/SupportChat";
import { sendSupportMessage } from "@/lib/support.functions";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({ meta: [{ title: "Support — Verify Number Hub" }, { name: "description", content: "Chat with support." }, { property: "og:title", content: "Support — Verify Number Hub" }, { property: "og:description", content: "Chat with support." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: SupportPage,
});

const QUICK = ["Deposit issue", "Withdraw issue", "OTP not arriving", "Buy number help"];

function SupportPage() {
  const { data: acct } = useAccount();
  const qc = useQueryClient();
  const sendFn = useServerFn(sendSupportMessage);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const uid = acct?.user.id;
  const chats = useQuery({
    queryKey: ["chats", uid],
    enabled: !!uid,
    queryFn: async () => (await supabase.from("support_chats").select("*").eq("user_id", uid!).order("created_at")).data,
  });
  useEffect(() => {
    const ch = supabase.channel(`chat-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "support_chats" }, () => qc.invalidateQueries({ queryKey: ["chats"] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [qc]);

  async function send(text: string) {
    if (!text.trim() || !uid || busy) return;
    setBusy(true);
    setMsg("");
    const p = sendFn({ data: { message: text.trim() } });
    setTimeout(() => qc.invalidateQueries({ queryKey: ["chats"] }), 600);
    try { await p; } catch (e) { toast.error((e as Error).message); setMsg(text); }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["chats"] });
  }

  return (
    <div className="min-w-0">
      <PageTitle title="Support" sub="Get an instant answer, and our team replies here too." />
      <div className="mb-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {QUICK.map((q) => <Button key={q} type="button" size="sm" variant="outline" disabled={busy} onClick={() => send(q)}>{q}</Button>)}
      </div>
      <ChatHistory msgs={chats.data} mine="user" empty="Say hello 👋" />
      {busy && <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Getting a quick answer…</p>}
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); void send(msg); }} className="mt-3 flex min-w-0 gap-2">
        <Input className="min-w-0" value={msg} maxLength={2000} onChange={(e) => setMsg(e.target.value)} placeholder="Type a message" />
        <Button variant="hero" disabled={busy} className="shrink-0">Send</Button>
      </form>
    </div>
  );
}

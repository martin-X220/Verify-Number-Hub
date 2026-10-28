import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/AppShell";

export const Route = createFileRoute("/_authenticated/support")({
  head: () => ({ meta: [{ title: "Support — VerifyNumber Hub" }, { name: "description", content: "Chat with support." }, { property: "og:title", content: "Support — VerifyNumber Hub" }, { property: "og:description", content: "Chat with support." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: SupportPage,
});

function SupportPage() {
  const { data: acct } = useAccount();
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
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

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!msg.trim() || !uid) return;
    const { error } = await supabase.from("support_chats").insert({ user_id: uid, message: msg.trim(), sender: "user" });
    if (error) return void toast.error(error.message);
    setMsg("");
    qc.invalidateQueries({ queryKey: ["chats"] });
  }

  return (
    <div>
      <PageTitle title="Support" sub="We usually reply within a few minutes." />
      <div className="flex h-[55vh] flex-col gap-2 overflow-y-auto rounded-2xl border border-border bg-card p-4">
        {chats.data?.map((c) => (
          <div key={c.id} className={`max-w-[80%] rounded-xl px-3 py-2 text-sm ${c.sender === "user" ? "self-end bg-primary text-primary-foreground" : "self-start bg-secondary"}`}>{c.message}</div>
        ))}
        {!chats.data?.length && <p className="m-auto text-sm text-muted-foreground">Say hello 👋</p>}
      </div>
      <form onSubmit={send} className="mt-3 flex gap-2">
        <Input value={msg} maxLength={2000} onChange={(e) => setMsg(e.target.value)} placeholder="Type a message" />
        <Button variant="hero">Send</Button>
      </form>
    </div>
  );
}

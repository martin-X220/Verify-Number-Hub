import { useEffect, useRef } from "react";

type Msg = { id: string; message: string; sender: string; created_at: string };

/** Scrollable chat history. `mine` is the sender shown on the right. */
export function ChatHistory({ msgs, mine, empty }: { msgs?: Msg[] | null | undefined; mine: string; empty: string }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs?.length]);
  return (
    <div className="flex h-[55vh] w-full min-w-0 flex-col gap-2 overflow-y-auto rounded-2xl border border-border bg-card p-3 sm:p-4">
      {msgs?.map((message) => {
        const isAdmin = message.sender === "admin";
        const isMine = message.sender === mine;
        return (
          <div key={message.id} className={`max-w-[85%] break-words rounded-xl px-3 py-2 text-sm ${isAdmin ? "border border-[#FF6F61]/40 bg-[#FF6F61]/15 text-foreground" : isMine ? "self-end bg-primary text-primary-foreground" : "self-start bg-secondary"}`}>
            <p className={`mb-0.5 text-[10px] font-semibold uppercase ${isAdmin ? "text-[#FF6F61]" : "text-muted-foreground"}`}>{isAdmin ? "Admin" : message.sender === "ai" ? "AI assistant" : "User"}</p>
            <p className="whitespace-pre-wrap">{message.message}</p>
            <p className="mt-1 text-[10px] opacity-70">{new Date(message.created_at).toLocaleString()}</p>
          </div>
        );
      })}
      {!msgs?.length && <p className="m-auto text-sm text-muted-foreground">{empty}</p>}
      <div ref={end} />
    </div>
  );
}

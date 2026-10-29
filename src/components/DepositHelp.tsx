import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { troubleshootDeposit } from "@/lib/deposit-help.functions";

export function DepositHelp() {
  const troubleshoot = useServerFn(troubleshootDeposit);
  const [problem, setProblem] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setAnswer(""); setError("");
    try {
      const result = await troubleshoot({ data: { problem, ...(reference.trim() ? { reference: reference.trim() } : {}) } });
      setAnswer(result.answer); setError(result.error);
    } catch { setError("Could not get troubleshooting steps. Please try later or contact Support."); }
    finally { setBusy(false); }
  }
  return <section className="border-t border-border pt-6">
    <h2 className="mb-3 text-lg font-semibold">Deposit help</h2>
    <form onSubmit={submit} className="space-y-3">
      <Input aria-label="Payment reference" placeholder="Payment reference (optional)" value={reference} onChange={(event) => setReference(event.target.value)} maxLength={150} />
      <Textarea aria-label="Deposit problem" placeholder="Describe your deposit problem" value={problem} onChange={(event) => setProblem(event.target.value)} required minLength={5} maxLength={2000} />
      <Button type="submit" variant="secondary" disabled={busy || problem.trim().length < 5}>{busy ? <Loader2 className="animate-spin" /> : <Sparkles />} {busy ? "Checking payment records…" : "Get troubleshooting steps"}</Button>
    </form>
    {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
    {answer && <div role="status" className="mt-4 whitespace-pre-wrap text-sm leading-relaxed">{answer}</div>}
  </section>;
}
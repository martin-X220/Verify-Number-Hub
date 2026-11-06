import { useEffect, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";

type Bank = { name: string; code: string };

/** Searchable bank picker; returns the selected bank's code (name is looked up by the caller). */
export function BankSelect({ banks, value, onChange, loading }: { banks?: Bank[] | undefined; value: string; onChange: (code: string) => void; loading?: boolean }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent | TouchEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("touchstart", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); };
  }, []);
  const selected = banks?.find((b) => b.code === value);
  const s = q.trim().toLowerCase();
  const list = (banks ?? []).filter((b) => !s || b.name.toLowerCase().includes(s) || (s === "gtb" && b.name.toLowerCase().includes("guaranty")));
  return (
    <div ref={ref} className="relative min-w-0">
      <button type="button" aria-label="Bank name" aria-expanded={open} onClick={() => setOpen(!open)} className="flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-sm">
        <span className={`truncate ${selected ? "" : "text-muted-foreground"}`}>{selected?.name ?? (loading ? "Loading banks…" : "Select bank")}</span>
        <ChevronDown className="h-4 w-4 shrink-0" />
      </button>
      {open && (
        <div className="absolute inset-x-0 top-11 z-40 rounded-lg border border-border bg-popover shadow-lg">
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input autoFocus aria-label="Search banks" placeholder="Search bank (e.g. kuda, opay, gtb)" className="h-10 w-full min-w-0 bg-transparent text-sm outline-none" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <ul role="listbox" className="max-h-64 overflow-y-auto py-1">
            {list.map((b) => (
              <li key={`${b.code}-${b.name}`}>
                <button type="button" role="option" aria-selected={b.code === value} className={`w-full px-3 py-2 text-left text-sm hover:bg-accent ${b.code === value ? "font-semibold text-primary" : ""}`} onClick={() => { onChange(b.code); setOpen(false); setQ(""); }}>{b.name}</button>
              </li>
            ))}
            {!list.length && <li className="px-3 py-2 text-sm text-muted-foreground">No banks found</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ChevronRight, FileText, LogOut, MessageCircle, Shield, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { PageTitle } from "@/components/AppShell";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTestMode } from "@/components/TestModeProvider";
import { dollars } from "@/lib/demo-numbers";
import { deleteMyAccount } from "@/lib/withdrawals.functions";

export const APP_VERSION = "1.0.0";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Verify Number Hub" }, { name: "description", content: "Manage your profile, privacy, notifications and account." }, { property: "og:title", content: "Settings — Verify Number Hub" }, { property: "og:description", content: "Manage your profile, privacy, notifications and account." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: SettingsPage,
});

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-2xl border border-border bg-card p-4 sm:p-5"><h2 className="mb-3 text-sm font-semibold">{title}</h2>{children}</section>;
}
const rowCls = "flex w-full items-center justify-between gap-3 rounded-lg px-1 py-3 text-sm hover:bg-accent";

function SettingsPage() {
  const test = useTestMode();
  const { data: acct } = useAccount();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const delFn = useServerFn(deleteMyAccount);
  const p = acct?.profile;
  const [form, setForm] = useState({ name: "", phone: "", email: "" });
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { if (p) setForm({ name: p.full_name ?? "", phone: p.phone ?? "", email: acct?.user.email ?? "" }); }, [p, acct?.user.email]);

  async function saveProfile(e: FormEvent) {
    e.preventDefault();
    if (!acct) return;
    setBusy("profile");
    const { error } = await supabase.from("profiles").update({ full_name: form.name.trim() || null, phone: form.phone.trim() || null }).eq("id", acct.user.id);
    if (error) toast.error(error.message);
    else if (form.email.trim() && form.email.trim() !== acct.user.email) {
      const r = await supabase.auth.updateUser({ email: form.email.trim() });
      if (r.error) toast.error(r.error.message); else toast.success("Profile saved. Check your new email to confirm the change.");
    } else toast.success("Profile saved");
    setBusy(null);
    qc.invalidateQueries({ queryKey: ["account"] });
  }
  async function changePw(e: FormEvent) {
    e.preventDefault();
    if (pw.length < 8) return void toast.error("Password must be at least 8 characters.");
    setBusy("pw");
    const { error } = await supabase.auth.updateUser({ password: pw });
    setBusy(null);
    if (error) toast.error(error.message); else { toast.success("Password changed"); setPw(""); }
  }
  async function toggleNotif(v: boolean) {
    if (!acct) return;
    const { error } = await supabase.from("profiles").update({ notifications_enabled: v }).eq("id", acct.user.id);
    if (error) toast.error(error.message); else qc.invalidateQueries({ queryKey: ["account"] });
  }
  async function signOut() {
    await qc.cancelQueries(); qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }
  async function del() {
    if (!confirm("Delete your account and all your data permanently? Any wallet balance will be lost. This cannot be undone.")) return;
    setBusy("del");
    try { await delFn(); toast.success("Account deleted"); await signOut(); } catch (e) { toast.error((e as Error).message); setBusy(null); }
  }

  return <div className="min-w-0 space-y-4">
    <div className="flex w-full gap-3 opacity-70" aria-label="Mobile apps coming soon">
      {[["Google Play", <svg key="g" width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0"><path d="M3 2L14 12L3 22V2Z" opacity="0.9" /><path d="M16 8L5 2L14 12L16 8Z" opacity="0.6" /><path d="M16 16L14 12L5 22L16 16Z" opacity="0.6" /></svg>], ["App Store", <svg key="a" width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className="shrink-0"><path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.03-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.74-.78-2.87-.76-1.47.02-2.83.86-3.59 2.18-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.24 2.73 2.2 1.1-.04 1.51-.71 2.84-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.13.84-1.22 1.18-2.41 1.2-2.47-.03-.01-2.3-.88-2.29-3.52zM14.2 6.13c.6-.74 1.01-1.76.9-2.78-.87.04-1.93.58-2.55 1.31-.56.65-1.05 1.69-.92 2.69.97.08 1.97-.49 2.57-1.22z" /></svg>]].map(([label, icon]) => (
        <div key={label as string} className="flex min-w-0 flex-1 select-none items-center gap-2 rounded-2xl border border-store-badge-border bg-store-badge px-3 py-3 text-store-badge-foreground shadow-sm sm:gap-3 sm:px-4">
          {icon}
          <div className="flex min-w-0 flex-col leading-tight"><span className="text-[11px] font-medium tracking-[0.12em]">COMING SOON ON</span><span className="truncate text-base font-bold sm:text-xl">{label}</span></div>
        </div>
      ))}
    </div>
    <PageTitle title="Settings" />
    <Section title="Profile Settings">
      <form onSubmit={saveProfile} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Input aria-label="Name" placeholder="Full name" value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input aria-label="Phone number" placeholder="Phone number" type="tel" value={form.phone} maxLength={20} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Input aria-label="Email" placeholder="Email" type="email" className="sm:col-span-2" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Button variant="hero" disabled={busy === "profile"} className="w-full sm:col-span-2 sm:w-auto">Save profile</Button>
      </form>
      <form onSubmit={changePw} className="mt-4 flex min-w-0 flex-col gap-2 border-t border-border pt-4 sm:flex-row">
        <Input aria-label="New password" type="password" placeholder="New password (min 8 characters)" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Button variant="outline" disabled={busy === "pw"} className="shrink-0">Change password</Button>
      </form>
    </Section>

    <Section title="Preferences">
      <div className="flex items-center justify-between gap-4 py-2">
        <label htmlFor="notif" className="text-sm">Notifications</label>
        <Switch id="notif" aria-label="Notifications" checked={p?.notifications_enabled ?? true} onCheckedChange={toggleNotif} />
      </div>
      <div className="flex items-center justify-between gap-4 py-2">
        <label htmlFor="test-mode" className="text-sm">Test Mode</label>
        <Switch id="test-mode" aria-label="Test Mode" checked={test.enabled} disabled={!test.ready} onCheckedChange={test.setEnabled} />
      </div>
      {test.enabled && <p className="text-sm text-muted-foreground">TEST wallet · {dollars(test.balance)} · No real funds</p>}
    </Section>

    <Section title="Help & legal">
      <Link to="/support" className={rowCls}><span className="flex items-center gap-2"><MessageCircle className="h-4 w-4" /> Contact Support</span><ChevronRight className="h-4 w-4" /></Link>
      <Link to="/privacy" className={rowCls}><span className="flex items-center gap-2"><Shield className="h-4 w-4" /> Privacy Policy</span><ChevronRight className="h-4 w-4" /></Link>
      <Link to="/terms" className={rowCls}><span className="flex items-center gap-2"><FileText className="h-4 w-4" /> Terms of Service</span><ChevronRight className="h-4 w-4" /></Link>
    </Section>

    <Section title="About Verify Number Hub">
      <p className="text-sm text-muted-foreground">Virtual phone numbers for WhatsApp, Telegram, TikTok and more, with a Naira wallet and instant OTP delivery.</p>
      <p className="mt-2 text-xs text-muted-foreground">App version {APP_VERSION}</p>
    </Section>

    <div className="space-y-2">
      <Button variant="outline" className="w-full" onClick={signOut}><LogOut /> Log out</Button>
      <Button variant="destructive" className="w-full" disabled={busy === "del"} onClick={del}><Trash2 /> Delete account</Button>
    </div>
  </div>;
}

import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { toast } from "sonner";
import { LayoutDashboard, Store, Smartphone, Wallet, ArrowUpFromLine, MessageCircle, Shield, LogOut, Settings } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAccount } from "@/hooks/use-account";
import { compactNaira, naira } from "@/lib/format";
import { TestModeProvider, useTestMode } from "@/components/TestModeProvider";
import { dollars } from "@/lib/demo-numbers";
import { RulesGate } from "@/components/RulesGate";
import { needsRulesAcceptance } from "@/lib/rules";

const NAV = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/store", label: "Store", icon: Store },
  { to: "/numbers", label: "Numbers", icon: Smartphone },
  { to: "/wallet", label: "Wallet", icon: Wallet },
  { to: "/withdraw", label: "Withdraw", icon: ArrowUpFromLine },
  { to: "/support", label: "Support", icon: MessageCircle },
] as const;

export function Logo() {
  return (
    <span className="flex shrink-0 items-center gap-2 font-display text-base font-bold sm:text-lg">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-brand text-primary-foreground">
        <Smartphone className="h-4 w-4" />
      </span>

      <span
        className="min-w-0 truncate whitespace-nowrap text-[0.7rem] leading-none tracking-tight text-foreground max-[359px]:text-[0.62rem] sm:text-base md:text-lg"
        title="Verify Number Hub"
      >
        Verify Number Hub
      </span>
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return <TestModeProvider><ShellContent>{children}</ShellContent></TestModeProvider>;
}

function ShellContent({ children }: { children: ReactNode }) {
  const { data } = useAccount();
  const test = useTestMode();
  const qc = useQueryClient();
  const navigate = useNavigate();

  useEffect(() => {
    if (data?.profile?.suspended) { toast.error("Your account has been suspended. Contact support."); void signOut(); }
  }, [data?.profile?.suspended]);

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  const rulesPending = needsRulesAcceptance(data?.profile);

  const linkCls = "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground";
  const activeCls = "!bg-sidebar-accent !text-sidebar-accent-foreground font-semibold";

  return (
    <>
    {data?.profile && <RulesGate profile={data.profile} onSignOut={() => void signOut()} />}
    <div inert={rulesPending} className="min-h-dvh w-full max-w-full overflow-x-clip md:flex">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar p-4 md:flex">
        <Link to="/dashboard" className="mb-8 px-2"><Logo /></Link>
        <nav className="flex flex-1 flex-col gap-1">
          {NAV.map((n) => (
            <Link key={n.to} to={n.to} className={linkCls} activeProps={{ className: activeCls }}>
              <n.icon className="h-4 w-4" /> {n.label === "Home" ? "Dashboard" : n.label === "Numbers" ? "My Numbers" : n.label}
            </Link>
          ))}
          {data?.isAdmin && (
            <Link to="/admin" className={linkCls} activeProps={{ className: activeCls }}>
              <Shield className="h-4 w-4" /> Admin
            </Link>
          )}
          <Link to="/settings" className={linkCls} activeProps={{ className: activeCls }}><Settings className="h-4 w-4" /> Settings</Link>
        </nav>
        <button onClick={signOut} className={linkCls}><LogOut className="h-4 w-4" /> Sign out</button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col" style={{ paddingTop: "max(24px, env(safe-area-inset-top) + 16px)" }}>
        <header className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-border bg-background/85 px-3 pb-3 pt-safe sm:px-4 backdrop-blur md:px-8">
          <Link to="/dashboard" className="shrink-0 md:hidden"><Logo /></Link>
          <span className="hidden text-sm text-muted-foreground md:block">{data?.profile?.email}</span>
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Link to="/wallet" className="min-w-0 truncate whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-1.5 text-xs font-semibold sm:px-3 sm:text-sm">
              <span className="hidden text-muted-foreground sm:inline">{test.enabled ? "TEST Bal " : "Bal "}</span>{test.enabled ? dollars(test.balance) : <><span className="sm:hidden">{compactNaira(data?.profile?.wallet_balance)}</span><span className="hidden sm:inline">{naira(data?.profile?.wallet_balance)}</span></>}
            </Link>
            <Link to="/settings" className="rounded-full border border-border p-1.5 md:hidden sm:p-2" aria-label="Settings"><Settings className="h-4 w-4" /></Link>
            {data?.isAdmin && <Link to="/admin" className="rounded-full border border-border p-1.5 md:hidden sm:p-2" aria-label="Admin"><Shield className="h-4 w-4" /></Link>}
            <button onClick={signOut} className="rounded-full border border-border p-1.5 md:hidden sm:p-2" aria-label="Sign out"><LogOut className="h-4 w-4" /></button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-3 pb-28 sm:px-4 pt-6 md:px-8 md:pb-10">{children}</main>
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-border bg-card/95 backdrop-blur md:hidden">
        {NAV.map((n) => (
          <Link key={n.to} to={n.to} className="flex min-w-0 flex-col items-center gap-1 py-2.5 text-[10px] text-muted-foreground" activeProps={{ className: "!text-primary" }}>
            <n.icon className="h-5 w-5 shrink-0" /> <span className="max-w-full truncate">{n.label}</span>
          </Link>
        ))}
      </nav>
    </div>
    </>
  );
}

export function PageTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="mb-6">
      <h1 className="break-words text-2xl font-bold md:text-3xl">{title}</h1>
      {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
    </div>
  );
}

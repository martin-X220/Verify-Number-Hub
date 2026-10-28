import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAccount } from "@/hooks/use-account";
import { initialDemoState, purchaseDemo, finishDemo, type DemoState } from "@/lib/demo-numbers";

type TestModeContextValue = DemoState & { ready: boolean; setEnabled: (enabled: boolean) => void; buy: (id: string) => void; act: (id: string, kind: "complete" | "cancel") => void };
const TestModeContext = createContext<TestModeContextValue | null>(null);
function Session({ userId, children }: { userId: string; children: ReactNode }) {
  const [state, setState] = useState(initialDemoState);
  const [ready, setReady] = useState(false);
  const key = `verify-number-test-mode:${userId}`;
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(key) ?? "null") as DemoState | null;
      if (stored && typeof stored.enabled === "boolean" && typeof stored.balance === "number" && Number.isFinite(stored.balance) && stored.balance >= 0 && Array.isArray(stored.orders)) setState(stored);
    } catch { /* Invalid local demo state falls back to a fresh demo wallet. */ }
    setReady(true);
  }, [key]);
  function save(next: DemoState) {
    localStorage.setItem(key, JSON.stringify(next));
    setState(next);
  }
  return <TestModeContext.Provider value={{ ...state, ready,
    setEnabled: (enabled) => save({ ...state, enabled }),
    buy: (id) => save(purchaseDemo(state, id, crypto.randomUUID(), Date.now())),
    act: (id, kind) => save(finishDemo(state, id, kind, Date.now())),
  }}>{children}</TestModeContext.Provider>;
}
export function TestModeProvider({ children }: { children: ReactNode }) {
  const { data } = useAccount();
  return <Session key={data?.user.id ?? "signed-out"} userId={data?.user.id ?? "signed-out"}>{children}</Session>;
}
export function useTestMode() {
  const context = useContext(TestModeContext);
  if (!context) throw new Error("Test mode requires the app shell.");
  return context;
}
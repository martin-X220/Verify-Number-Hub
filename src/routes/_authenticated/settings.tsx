import { createFileRoute } from "@tanstack/react-router";
import { PageTitle } from "@/components/AppShell";
import { Switch } from "@/components/ui/switch";
import { useTestMode } from "@/components/TestModeProvider";
import { dollars } from "@/lib/demo-numbers";

export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — VerifyNumber Hub" }, { name: "description", content: "Manage number purchasing test mode." }, { property: "og:title", content: "Settings — VerifyNumber Hub" }, { property: "og:description", content: "Manage number purchasing test mode." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: SettingsPage,
});
function SettingsPage() {
  const test = useTestMode();
  return <div>
    <PageTitle title="Settings" />
    <div className="flex items-center justify-between gap-4 border-b border-border py-4">
      <label htmlFor="test-mode" className="font-semibold">Test Mode</label>
      <Switch id="test-mode" aria-label="Test Mode" checked={test.enabled} disabled={!test.ready} onCheckedChange={test.setEnabled} />
    </div>
    {test.enabled && <p className="mt-4 text-sm text-muted-foreground">TEST wallet · {dollars(test.balance)} · No real funds</p>}
  </div>;
}
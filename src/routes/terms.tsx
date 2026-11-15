import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";

export const Route = createFileRoute("/terms")({
  head: () => ({ meta: [{ title: "Terms of Service — Verify Number Hub" }, { name: "description", content: "The rules for using Verify Number Hub." }, { property: "og:title", content: "Terms of Service — Verify Number Hub" }, { property: "og:description", content: "The rules for using Verify Number Hub." }, { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <LegalPage title="Terms of Service" updated="November 2026">
      <section><h2>Using the service</h2><p>Verify Number Hub provides temporary virtual numbers for receiving verification codes. You must be 18 or older and provide accurate account details.</p></section>
      <section><h2>Wallet</h2><p>Deposits are credited after the payment provider confirms them. Wallet funds are used to buy numbers and can be withdrawn to your verified bank account (₦100 to ₦1,000,000 per request), subject to admin review.</p></section>
      <section><h2>Numbers and refunds</h2><p>If no code arrives, you can cancel and get a refund to your wallet. Once a code has been received, the purchase is final.</p></section>
      <section><h2>Acceptable use</h2><p>Do not use numbers for fraud, spam, harassment, or anything illegal or against a platform's rules. We may block or suspend accounts that break these terms.</p></section>
      <section><h2>Liability</h2><p>The service is provided as is. We are not responsible for actions taken by third-party platforms on accounts you register.</p></section>
      <section><h2>Changes</h2><p>We may update these terms; continued use means you accept the latest version. Questions? Contact Support in the app.</p></section>
    </LegalPage>
  ),
});

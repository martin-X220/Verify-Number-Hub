import { createFileRoute } from "@tanstack/react-router";
import { LegalPage } from "@/components/LegalPage";

export const Route = createFileRoute("/privacy")({
  head: () => ({ meta: [{ title: "Privacy Policy — Verify Number Hub" }, { name: "description", content: "What data Verify Number Hub collects and how we use it." }, { property: "og:title", content: "Privacy Policy — Verify Number Hub" }, { property: "og:description", content: "What data Verify Number Hub collects and how we use it." }, { property: "og:type", content: "article" }, { name: "twitter:card", content: "summary" }] }),
  component: () => (
    <LegalPage title="Privacy Policy" updated="November 2026">
      <section><h2>Data we collect</h2><p>Account details (name, email, phone number), wallet activity (deposits, purchases, refunds, withdrawals), the bank account you verify for withdrawals, numbers you buy and the verification codes they receive, and messages you send to Support.</p></section>
      <section><h2>How we use it</h2><p>To run your account and wallet, deliver numbers and codes, process payments and payouts, prevent fraud, answer support requests, and meet legal obligations. Support messages may be processed by an AI assistant to give you instant answers.</p></section>
      <section><h2>Payments</h2><p>Card payments are handled by Paystack or Flutterwave. We never see or store your full card details. Bank details are checked with Paystack before withdrawals.</p></section>
      <section><h2>Sharing</h2><p>We share data only with the payment and number providers needed to serve you, or when required by law. We do not sell your data.</p></section>
      <section><h2>Retention and deletion</h2><p>We keep records while your account is active and as required for financial records. You can delete your account anytime from Settings.</p></section>
      <section><h2>Your rights</h2><p>You can view and update your profile in Settings and contact Support for any privacy question.</p></section>
    </LegalPage>
  ),
});

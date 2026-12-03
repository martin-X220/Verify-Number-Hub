<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep the supplied name/dial country array in `src/data/countries.ts` with a separate ISO-code mapping; inventory and store filters require ISO codes, while phone storage combines the selected dial and local number.
- Share provider-response validation between Paystack return verification and webhooks; both paths must verify with Paystack before using the unique-reference credit RPC.
- Keep test-mode orders and wallet state in a user-scoped local demo provider, never in real orders or balances; gate supplier calls until hydration resolves the selected mode.
- Deposit troubleshooting reads only authenticated caller-owned payment records and uses server-only Lovable AI Responses helpers; generated advice cannot mutate payment status or wallet balances.
- Paystack checkout, verification, and webhooks share the builder-selected saved test credential reference so all payment paths use the same account.
- 5sim purchases reserve funds atomically before supplier allocation; uncertain responses remain pending for reconciliation rather than retrying or refunding an unknown supplier outcome.
- Admin earnings are posted only by the orders trigger into an idempotent ledger (unique reference per sale/reversal); never credit admin balance from app code, to avoid double credits.
- Withdrawals only use server-verified bank accounts (written by service role after Paystack resolve); payouts that Paystack definitively rejects are refunded atomically via fail_withdrawal_payout; uncertain (processing) payouts are never refunded.
- The rules-acceptance gate renders from AppShell and requires exact version equality; acceptance is written only through accept_rules, which rejects versions other than current_rules_version(). Bump RULES_VERSION and the database current_rules_version() together so clients cannot pre-accept future rules.
- Offline support uses vite-plugin-pwa (generateSW, output into the published static folder) with public/manifest.json as the only manifest; the worker registers only through src/lib/pwa.ts behind the pwa-guard host checks, so dev and Lovable previews never get stale caches.
- Keep the authenticated layout, each page, and payment webhooks in their matching route files; this prevents accidental page swaps and preserves the server-only webhook boundary.
- Payment return destinations use an exact project-origin allowlist; update it when adding a verified domain to prevent external redirects.
- Internal pricing tables are admin-readable only; authenticated Store handlers calculate sale prices server-side without returning private pricing configuration.

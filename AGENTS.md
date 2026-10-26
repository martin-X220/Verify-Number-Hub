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

- Paystack checkout is initialized server-side and resumed with the official inline SDK; no client callback may credit a wallet.
- Persist Paystack deposit intents and settle them through a service-only row-locked RPC after provider verification, so references, owners, currency, amounts, and retries are bound atomically.

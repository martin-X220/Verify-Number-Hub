# Verify Number Hub - Buy Virtual Numbers Instantly

Buy virtual numbers for WhatsApp, Telegram, Gmail verification with Naira. Fast, cheap, instant SMS codes.

**Live app**: https://verify-number-hub.lovable.app

Powered by 5sim - Real Numbers. Wallet funding via Paystack.

## Run locally

```bash
npm install
cp .env.example .env   # fill in your own values
npm run dev
```

## Environment variables

See `.env.example`. Browser values start with `VITE_`. Server-only secrets (`FIVESIM_API_KEY`, `PAYSTACK_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `LOVABLE_API_KEY`) are read only inside server functions and must never be committed.

## Database

The schema, row-level security policies and functions live in `drizzle/migrations/`. Apply them in order to a fresh Supabase project to recreate the database (profiles/wallet balance, wallet_transactions, orders, supplier_purchases, withdrawals, bank_accounts, pricing, ledger, support).

## Deploying elsewhere

This is a TanStack Start app (React + server functions). It builds for Cloudflare Workers by default (`npm run build`). To host on Vercel or another platform, switch the server preset in `vite.config.ts` to that platform and set the same environment variables there.

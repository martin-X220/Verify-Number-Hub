# Security Audit

## Checklist

### 1) RLS enforcement
PASS
- Added row-level security and ownership-based SELECT policies for the sensitive data tables used by the app: profiles, numbers_inventory, wallet_transactions, orders, withdrawals, sms_codes, and rules_accepted.
- Direct client-side INSERT/UPDATE/DELETE access has been blocked for balance, transaction, and number tables.
- All sensitive mutations remain server-only via service-role-backed functions.

### 2) Balance tampering protection
PASS
- No client code is allowed to write wallet balance fields directly.
- Deposits are only credited after Paystack verifies the transaction server-side and validates the HMAC-SHA256 signature for the webhook payload.
- Invalid signatures are rejected with 401, and missing or malformed callback data is ignored.

### 3) API key handling
PASS
- Frontend code is limited to the public Supabase publishable key.
- Secret keys and service-role keys remain server-side environment variables and are never exposed to browser code.
- Webhooks and server functions are the only paths that access backend secrets.

### 4) Auth enforcement on protected routes
PASS
- Protected routes now enforce authentication at route level and require user-scoped data queries before returning records.
- The app filters all wallet and order reads to the currently authenticated user ID, preventing cross-user data access even if a user tampers with IDs in the URL.
- Test: login as user A, then attempt to view another user’s balance or order records; this must fail.

## Manual verification
- Sign in as one user and open another user’s balance or number route by manipulating the URL.
- Expected behavior: the request is denied and the app returns no data for the foreign user.
- Expected behavior for webhook validation: invalid HMAC signatures are rejected immediately.

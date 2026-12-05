# Requested updates
- [ ] December 4: repair latest build failures and verify Store, My Numbers and Admin Support without changing Header/Paystack/navigation.
## December 3 combined request
- [ ] Public search files, requested homepage metadata and real destination pages
- [ ] Import every 5sim service/country/operator; safe public sale-price reads; manual and six-hour sync
- [ ] Store selection tables, real stock thresholds and live stock check before charging
- [ ] Admin sync management and Live Balance with verified-bank payout
- [ ] Admin Support outreach, private messages, unread indicators and filters
- [ ] Suspended-admin restrictions across all admin paths; pricing/rules/return security checks
- [ ] First full catalog sync, signed-in verification, tests and security before/after report

## Selected security fixes (December 3)
- [x] Restrict payment return destinations; validate rules versions; block suspended-admin financial totals; protect internal pricing reads, preserving Store sale prices; 30 tests passed and customer/suspended-admin/active-admin access verified; all eight selected findings resolved.

- [ ] Verify Paystack test checkout using the saved credential reference. Blocked: Paystack still returns Invalid key after the secret update; a valid Paystack test secret is required.
- [x] Add AI Gateway deposit troubleshooting in Wallet using authenticated payment status; verified generated advice through the signed-in UI and successful gateway logs.
- [x] Add Settings Test Mode toggle, TEST-labeled USA/Nigeria/UK demo inventory, isolated demo-wallet deductions, and OTP 123456 after 10 seconds; verified purchase through OTP.
- [x] Connect live SMS-MAN inventory and purchase/OTP/cancellation paths without changing the design; live supplier stock verified.
- [ ] Verify a paid real supplier purchase and OTP. Blocked: requesting account has no wallet funds; no real supplier purchase was made.
- [x] Expand inventory coverage with actual supplier stock refreshed every minute; availability cannot be guaranteed for every country.
- [x] Expand country selectors using the supplied list and save phone numbers with the selected dialing prefix.
- [x] Preserve Paystack initialization and add server verification and result messages; enforce the selected test mode.
- [x] Verify signed-in country filtering and run all 8 relevant tests.
- [ ] Verify successful Paystack checkout and wallet credit. Blocked: Paystack rejects the saved test credential as invalid.
- [ ] Verify inventory phone entry through the admin screen. Blocked: the requesting account has no admin access; do not change permissions for testing.- [x] Wallet: max deposit ₦1,000,000 label + friendly message; copy icon for full payment references
- [x] My Numbers: hide "Mark completed" until OTP arrives
- [ ] Full Paystack test deposit: blocked by Paystack's human check for automated browsers; needs a manual run
- [x] Withdrawals: escrow, verified bank, 1M limit, Paystack auto-payout with retry
- [x] Number sales credit admin balance (with admin history), Revenue = sales; backfill past orders
- [x] Support: stored messages, AI quick replies, quick buttons, admin inbox
- [x] Settings page with profile, legal pages, notifications, logout, delete account
- [x] Admin user management (search, suspend, delete)
- [x] Admin number edit/delete
- [x] Withdraw mobile fixes; failed payouts refund + Starter note
- [x] OTP copy button in My Numbers
- [x] Admin Paystack Settlement, admin withdrawal, Admin Bal breakdown + note
- [x] Searchable bank dropdown on Withdraw
- [x] Rules popup: block all navigation/back until accepted, no content behind it is usable, saves acceptance, version-based re-ask
- [x] Login/Sign Up eye toggles + Forgot Password reset flow (clear sent/expired/invalid states)
- [x] Sign up a fresh account, run the 7s rules countdown, confirm has_accepted_rules saves and the app is blocked until accepted
- [x] PWA: manifest (user-supplied name/ids/colors), uploaded icon at 192/512 + apple-touch-icon, guarded offline service worker for homepage, pass PWABuilder checks
- [ ] Run PWABuilder against the published site. Blocked: the install and offline changes only go live after you publish.

## Queue (Nov 2026)
- [ ] 5sim replaces SMS-Man (server-only key, 5s polling, 15-min auto cancel/refund, auto-finish, admin balance/orders/pricing tiers)
- [ ] Settings coming-soon store badges; landing stats bar; SEO file fixes
- [ ] App name: manifest name "Verify Number Hub"/short "VerifyHub"; header never truncates name (compact balance)
- [ ] iPhone: no sideways shift after search keyboard (16px inputs, overflow-x hidden)
- [ ] noindex private pages; robots.txt; admin guard
- [ ] README + .env.example for code ownership; rename leftovers
- [ ] Admin Live Balance page
- [ ] Native store apps (blocked: cannot build Android/iOS binaries here)

## SEO review and preview repair
- [x] Repair corrupted route files and verify the preview (build OK, 14 tests pass, signed-in pages checked).
- [x] Verify stale heading, social-title and sitemap findings; all three already corrected in source/live HTML and recorded fixed.
- [x] Verify Google Search Console ownership and submit the public sitemap; published META tag, Google confirmed siteOwner, sitemap submission accepted.

## Combined 5sim repair (December 2)
- [ ] Live catalog independent of balance; England mapping, supplier metrics and stock badges
- [ ] Shared five-minute price cache, request deduplication and refresh controls
- [ ] Admin editable pricing/overrides (waiting: conflicting formula answer)
- [ ] Vendor selection tests; real balance and currency evidence
- [ ] My Numbers active-only completion and safe single refunds/history
- [ ] Refund log/reversals, API logs, purchase/sale reconciliation (waiting: revenue timing answer)
- [ ] Review nine pending orders before deletion; never delete uncertain real allocations
- [ ] Admin Live Balance and verified payout flow
- [ ] Login cooldown from upload; explain server-side protection limits
- [ ] Publish after checks; install guide with existing icon (native binaries unsupported here)
- [ ] Real purchase/SMS verification (requires permission to spend and usable wallet/supplier funds)

## Latest scope (December 4)
- [ ] Finish build repair, immediate France/UK/USA search and France fallback display.
- [ ] Paystack only; fixed verifynumberhub.lovable.app wallet callback; once-only verification and success message.
- [ ] Targeted tests and phone checks; one requested commit. No new pages or fake availability.
- Earlier new-page and broader catalog work deferred by latest scope.

## Latest verification
- [x] Automatic build passes; 48 targeted tests pass; signed-in phone Store search filters France/UK/USA and Admin Message Users loads without page errors.
- [x] Removed fabricated fallback stock count; unknown stock is explicitly unconfirmed and Buy still requires live supplier stock.
- [ ] Real England purchase and ₦1,000 deposit remain unverified; no money was spent during checks.
- [ ] Publishing left to Lovable Pull + Publish as requested; requested destination domain availability not verified.

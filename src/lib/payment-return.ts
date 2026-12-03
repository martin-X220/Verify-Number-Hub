const PAYMENT_ORIGINS = new Set([
  "https://verify-number-hub.lovable.app",
  "https://id-preview--b10c5258-8a24-47df-9404-7b8f85bbb07d.lovable.app",
]);

/** Payment returns may only target this app, never a caller-selected site. */
export function paymentReturnUrl(origin: string, reference: string, development = false): string {
  const url = new URL(origin);
  const local = development && (url.origin === "http://localhost:8080" || url.origin === "http://127.0.0.1:8080");
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash || (!PAYMENT_ORIGINS.has(url.origin) && !local)) {
    throw new Error("Please start your payment from Verify Number Hub.");
  }
  const callback = new URL("/wallet", url.origin);
  callback.searchParams.set("ref", reference);
  return callback.toString();
}
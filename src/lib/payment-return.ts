const PAYMENT_ORIGINS = new Set([
  "https://verify-number-hub.lovable.app",
  "https://verifynumberhub.com",
  "https://www.verifynumberhub.com",
  "https://id-preview--b10c5258-8a24-47df-9404-7b8f85bbb07d.lovable.app",
]);

/** Payment return destinations are restricted to the app's exact trusted origins. */
export function paymentReturnUrl(origin: string, reference: string, development = false): string {
  const url = new URL(origin);
  const local = development && ["http://localhost:8080", "http://127.0.0.1:8080", "http://localhost:5173"].includes(url.origin);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash || (!PAYMENT_ORIGINS.has(url.origin) && !local)) {
    throw new Error("Invalid payment return URL.");
  }
  const callback = new URL("/wallet", url.origin);
  callback.searchParams.set("ref", reference);
  return callback.toString();
}

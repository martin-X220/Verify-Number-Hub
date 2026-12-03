const PAYMENT_ORIGINS = new Set([
  "https://verifynumberhub.com",
  "https://www.verifynumberhub.com",
  "https://id-preview--b10c5258-8a24-47df-9404-7b8f85bbb07d.lovable.app",
]);

/** Payment return destinations are restricted to the app's exact trusted origins. */
export function paymentReturnUrl(origin: string, reference: string): string {
  const url = new URL(origin);
  if (url.username || url.password || url.pathname !== "/" || url.search || url.hash || !PAYMENT_ORIGINS.has(url.origin)) {
    throw new Error("Invalid payment return URL.");
  }
  const callback = new URL("/wallet", url.origin);
  callback.searchParams.set("ref", reference);
  return callback.toString();
}

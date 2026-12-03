/** Build the wallet callback without relying on referrer or browser session state. */
export function paymentReturnUrl(origin: string, reference: string): string {
  const url = new URL(origin);
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) {
    throw new Error("Invalid payment return URL.");
  }
  const callback = new URL("/wallet", url.origin);
  callback.searchParams.set("ref", reference);
  return callback.toString();
}

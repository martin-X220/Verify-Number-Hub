export const PLATFORMS = ["WhatsApp", "Instagram", "Facebook", "Telegram", "TikTok", "Twitter", "Gmail", "Other"];

export const COUNTRIES: Record<string, string> = {
  NG: "Nigeria", US: "United States", GB: "United Kingdom", IN: "India", GH: "Ghana", KE: "Kenya",
  ZA: "South Africa", CA: "Canada", DE: "Germany", FR: "France", BR: "Brazil", ID: "Indonesia",
};

export function flag(code: string) {
  const c = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return "🌐";
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

export function naira(n: number | string | null | undefined) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(n ?? 0));
}

export function errMsg(e: unknown) {
  const m = (e as { message?: string })?.message ?? String(e);
  if (m.includes("NUMBER_TAKEN")) return "Sorry, this number was just sold, please pick another";
  if (m.includes("INSUFFICIENT_FUNDS")) return "Insufficient wallet balance. Please deposit first.";
  if (m.includes("TOO_EARLY")) return "You can cancel only after 10 minutes without an OTP.";
  if (m.includes("OTP_ALREADY_RECEIVED")) return "An OTP was already received for this number.";
  if (m.includes("INVALID_ACCOUNT")) return "Account number must be 10 digits.";
  if (m.includes("FORBIDDEN")) return "You don't have permission for this.";
  return m;
}

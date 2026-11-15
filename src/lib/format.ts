import { COUNTRIES as COUNTRY_LIST, COUNTRY_CODES } from "@/data/countries";

export const PLATFORMS = ["WhatsApp", "Instagram", "Facebook", "Telegram", "TikTok", "Twitter", "Gmail", "Other"];

export const COUNTRIES: Record<string, string> = Object.fromEntries(
  COUNTRY_LIST.map(({ name }) => [COUNTRY_CODES[name], name]),
);

export function flag(code: string) {
  const c = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(c)) return "🌐";
  return String.fromCodePoint(...[...c].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

export function naira(n: number | string | null | undefined) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 2 }).format(Number(n ?? 0));
}

// Short balance for tight headers: ₦8.99M, ₦12.5K. Rounds down so it never overstates.
export function compactNaira(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  const fmt = (x: number, u: string) => `₦${(Math.floor(x * 100) / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}${u}`;
  if (Math.abs(v) >= 1e6) return fmt(v / 1e6, "M");
  if (Math.abs(v) >= 1e4) return fmt(v / 1e3, "K");
  return naira(v);
}

export function errMsg(e: unknown) {
  const m = (e as { message?: string })?.message ?? String(e);
  if (m.includes("NUMBER_TAKEN")) return "Sorry, this number was just sold, please pick another";
  if (m.includes("INSUFFICIENT_FUNDS")) return "Insufficient wallet balance. Please deposit first.";
  if (m.includes("TOO_EARLY")) return "You can cancel 20 seconds after purchase if no OTP has arrived.";
  if (m.includes("OTP_ALREADY_RECEIVED")) return "An OTP was already received for this number.";
  if (m.includes("INVALID_ACCOUNT")) return "Account number must be 10 digits.";
  if (m.includes("MAX_WITHDRAWAL")) return "Max withdrawal is ₦1,000,000";
  if (m.includes("MIN_WITHDRAWAL")) return "Minimum withdrawal is ₦100";
  if (m.includes("BANK_NOT_VERIFIED")) return "Please verify your bank account first.";
  if (m.includes("NOT_PENDING")) return "This withdrawal was already reviewed.";
  if (m.includes("FORBIDDEN")) return "You don't have permission for this.";
  return m;
}

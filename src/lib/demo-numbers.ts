export const DEMO_PRICE = 0.5;
export const DEMO_START_BALANCE = 10;
export const DEMO_OTP_DELAY = 10_000;
export const DEMO_OTP = "123456";
export const DEMO_COUNTRIES = [
  { code: "US", name: "United States", phone: "+1 555 0100", masked: "+1 555 **00" },
  { code: "NG", name: "Nigeria", phone: "+234 800 000 0100", masked: "+23480** *** 0100" },
  { code: "GB", name: "United Kingdom", phone: "+44 7700 900100", masked: "+4477** *** 0100" },
];
export const DEMO_SERVICES = ["WhatsApp", "Instagram", "Facebook", "TikTok"];
export type DemoOrder = { id: string; country_code: string; platform: string; phone_number: string; amount_paid: number; created_at: string; status: "active" | "completed" | "cancelled" };
export type DemoState = { enabled: boolean; balance: number; orders: DemoOrder[] };
export function initialDemoState(): DemoState { return { enabled: false, balance: DEMO_START_BALANCE, orders: [] }; }
export function demoInventory() {
  return DEMO_COUNTRIES.flatMap((country) => DEMO_SERVICES.map((platform) => ({ id: `TEST-${country.code}-${platform}`, country_code: country.code, platform, masked_number: country.masked, phone_number: country.phone, price: DEMO_PRICE })));
}
export function purchaseDemo(state: DemoState, itemId: string, id: string, now: number): DemoState {
  if (!state.enabled) throw new Error("Test Mode is off.");
  const item = demoInventory().find((item) => item.id === itemId);
  if (!item) throw new Error("Test number not found.");
  if (state.balance < DEMO_PRICE) throw new Error("Insufficient test wallet balance.");
  return { ...state, balance: Math.round((state.balance - DEMO_PRICE) * 100) / 100, orders: [{ id, country_code: item.country_code, platform: item.platform, phone_number: item.phone_number, amount_paid: DEMO_PRICE, created_at: new Date(now).toISOString(), status: "active" }, ...state.orders] };
}
export function demoCode(order: DemoOrder, now: number) {
  return order.status === "active" && now - Date.parse(order.created_at) >= DEMO_OTP_DELAY ? DEMO_OTP : null;
}
export function finishDemo(state: DemoState, id: string, kind: "complete" | "cancel", now: number): DemoState {
  const order = state.orders.find((order) => order.id === id);
  if (!order || order.status !== "active") throw new Error("Test order is no longer active.");
  if (kind === "cancel" && demoCode(order, now)) throw new Error("An OTP was already received for this number.");
  return { ...state, balance: kind === "cancel" ? state.balance + order.amount_paid : state.balance, orders: state.orders.map((order) => order.id === id ? { ...order, status: kind === "cancel" ? "cancelled" : "completed" } : order) };
}
export function dollars(value: number) { return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value); }
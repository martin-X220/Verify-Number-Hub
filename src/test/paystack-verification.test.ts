import { describe, expect, it } from "vitest";
import { validatePaystackPayment } from "@/lib/paystack-verification";

const userId = "d17ea69d-1b63-47aa-96e6-0dd170d909a6";
const reference = "PSK_test-deposit";
function payment() { return { status: true, data: { status: "success", reference, amount: 100000, currency: "NGN", metadata: { user_id: userId } } }; }
describe("Server-side Paystack verification", () => {
  it("accepts a verified successful NGN payment", () => {
    expect(validatePaystackPayment(payment(), reference, userId).amount).toBe(100000);
  });
  it("rejects unsuccessful payments before crediting", () => {
    const payload = payment(); payload.data.status = "failed";
    expect(() => validatePaystackPayment(payload, reference)).toThrow();
  });
  it("rejects an unsuccessful provider response", () => {
    const payload = payment(); payload.status = false;
    expect(() => validatePaystackPayment(payload, reference)).toThrow();
  });
  it("rejects a different payment reference", () => {
    expect(() => validatePaystackPayment(payment(), "PSK_another")).toThrow();
  });
  it("rejects payments belonging to another wallet", () => {
    expect(() => validatePaystackPayment(payment(), reference, "22222222-2222-4222-8222-222222222222")).toThrow();
  });
  it("rejects non-NGN payments", () => {
    const payload = payment(); payload.data.currency = "USD";
    expect(() => validatePaystackPayment(payload, reference)).toThrow();
  });
  it("rejects invalid amounts", () => {
    const payload = payment(); payload.data.amount = -100;
    expect(() => validatePaystackPayment(payload, reference)).toThrow();
  });
});
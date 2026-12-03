import { describe, expect, it } from "vitest";
import { verifiedPaystackTransaction } from "@/lib/paystack";

const reference = "VNH_1764840000000_a8k2m9x1";
const tx = { status: "success", domain: "live", reference, amount: 100000, currency: "NGN", metadata: { user_id: "user-1" } };
describe("Paystack verification safety", () => {
  it("accepts a provider-confirmed payment for the current user", () => {
    expect(verifiedPaystackTransaction({ status: true, data: tx }, reference, "user-1")?.amount).toBe(100000);
  });
  it("accepts the previous reference format for reconciliation", () => {
    const legacy = "PSK_12345678-1234-1234-1234-123456789012";
    expect(verifiedPaystackTransaction({ status: true, data: { ...tx, reference: legacy } }, legacy, "user-1")?.reference).toBe(legacy);
  });
  it("never accepts an unsuccessful verification", () => {
    expect(verifiedPaystackTransaction({ status: false, data: tx }, reference)).toBeNull();
    expect(verifiedPaystackTransaction({ status: true, data: { ...tx, status: "failed" } }, reference)).toBeNull();
  });
  it("rejects another user's payment", () => {
    expect(verifiedPaystackTransaction({ status: true, data: tx }, reference, "user-2")).toBeNull();
  });
  it("rejects mismatched references, currencies, and invalid amounts", () => {
    for (const override of [{ reference: "different" }, { currency: "USD" }, { amount: 0 }, { amount: 100.5 }]) {
      expect(verifiedPaystackTransaction({ status: true, data: { ...tx, ...override } }, reference)).toBeNull();
    }
  });
});

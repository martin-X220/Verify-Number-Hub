import { describe, expect, it } from "vitest";
import { initialDemoState, demoInventory, purchaseDemo, demoCode, finishDemo } from "@/lib/demo-numbers";
describe("Test mode numbers", () => {
  it("offers USA, Nigeria, and UK TEST numbers at $0.50", () => {
    const items = demoInventory();
    expect(new Set(items.map((item) => item.country_code))).toEqual(new Set(["US", "NG", "GB"]));
    expect(items.every((item) => item.price === 0.50 && item.id.startsWith("TEST-"))).toBe(true);
    expect(items).toHaveLength(12);
  });
  it("deducts $0.50 only from the separate test wallet", () => {
    const state = { ...initialDemoState(), enabled: true };
    const result = purchaseDemo(state, "TEST-US-WhatsApp", "order-1", 1000);
    expect(result.balance).toBe(9.5);
    expect(state.balance).toBe(10);
    expect(result.orders[0]?.phone_number).toBe("+1 555 0100");
  });
  it("returns fake OTP 123456 at exactly ten seconds, not before", () => {
    const order = purchaseDemo({ ...initialDemoState(), enabled: true }, "TEST-US-WhatsApp", "order-1", 1000).orders[0];
    if (!order) throw new Error("Missing test order");
    expect(demoCode(order, 10999)).toBeNull();
    expect(demoCode(order, 11000)).toBe("123456");
  });
  it("rejects test purchases when disabled or insufficiently funded", () => {
    expect(() => purchaseDemo(initialDemoState(), "TEST-US-WhatsApp", "order-1", 1000)).toThrow("Test Mode is off");
    expect(() => purchaseDemo({ ...initialDemoState(), enabled: true, balance: 0.49 }, "TEST-US-WhatsApp", "order-1", 1000)).toThrow("Insufficient");
  });
  it("refunds a test cancellation once, never twice", () => {
    const bought = purchaseDemo({ ...initialDemoState(), enabled: true }, "TEST-US-WhatsApp", "order-1", 1000);
    const cancelled = finishDemo(bought, "order-1", "cancel", 2000);
    expect(cancelled.balance).toBe(10);
    expect(() => finishDemo(cancelled, "order-1", "cancel", 2000)).toThrow();
  });
});
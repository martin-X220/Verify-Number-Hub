import { describe, expect, it } from "vitest";
import { paymentReturnUrl } from "@/lib/payment-return";

const reference = "VNH_1764840000000_a8k2m9x1";
describe("payment return destinations", () => {
  it("returns Paystack and Flutterwave payments to the app wallet", () => {
    for (const ref of [reference, "FLW_example"]) {
      expect(paymentReturnUrl("https://verify-number-hub.lovable.app", ref)).toBe(`https://verify-number-hub.lovable.app/wallet?ref=${ref}`);
    }
  });
  it("preserves the exact project preview", () => {
    expect(paymentReturnUrl("https://id-preview--b10c5258-8a24-47df-9404-7b8f85bbb07d.lovable.app", reference)).toContain(`/wallet?ref=${reference}`);
  });
  it.each(["https://evil.example", "https://verify-number-hub.lovable.app.evil.example", "https://verify-number-hub.lovable.app@evil.example", "https://verify-number-hub.lovable.app/redirect", "https://verify-number-hub.lovable.app?next=evil", "http://localhost:8080"])("rejects unapproved destination %s", (origin) => {
    expect(() => paymentReturnUrl(origin, reference)).toThrow();
  });
  it("allows local payments only during development", () => {
    expect(paymentReturnUrl("http://localhost:8080", reference, true)).toBe(`http://localhost:8080/wallet?ref=${reference}`);
  });
});

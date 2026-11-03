import { describe, expect, it } from "vitest";
import { namesMatch } from "@/lib/withdrawals.functions";

describe("Withdrawal account name check", () => {
  it("accepts typed names that appear in the verified bank name", () => {
    expect(namesMatch("Martin Nnamdi", "NNAMDI MARTIN CHIGBATA")).toBe(true);
  });
  it("rejects a different name", () => {
    expect(namesMatch("John Doe", "NNAMDI MARTIN CHIGBATA")).toBe(false);
  });
  it("needs at least two names", () => {
    expect(namesMatch("Martin", "NNAMDI MARTIN CHIGBATA")).toBe(false);
  });
});

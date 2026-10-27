import { describe, expect, it } from "vitest";
import { COUNTRIES, COUNTRY_CODES, fullPhoneNumber } from "@/data/countries";

describe("Supplied country list", () => {
  it("keeps all 203 supplied entries with unique inventory country codes", () => {
    expect(COUNTRIES).toHaveLength(203);
    const codes = COUNTRIES.map(({ name }) => COUNTRY_CODES[name]);
    expect(codes.every((code) => typeof code === "string" && /^[A-Z]{2}$/.test(code))).toBe(true);
    expect(new Set(codes).size).toBe(203);
    expect(COUNTRY_CODES["Nigeria"]).toBe("NG");
    expect(COUNTRY_CODES["Canada"]).toBe("CA");
    expect(COUNTRY_CODES["United States"]).toBe("US");
  });
  it("stores the selected dial plus phone", () => {
    expect(fullPhoneNumber("+234", "8123456789")).toBe("+2348123456789");
    expect(fullPhoneNumber("+1-869", "1234567")).toBe("+1-8691234567");
  });
});
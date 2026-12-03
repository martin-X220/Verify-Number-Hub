import { describe, expect, it } from "vitest";
import { needsRulesAcceptance, RULES_COUNTDOWN_SECONDS } from "@/lib/rules";

describe("rules acceptance", () => {
  it("asks a new user who has never accepted", () => {
    expect(needsRulesAcceptance({ has_accepted_rules: false, accepted_rules_version: null }, 1)).toBe(true);
  });

  it("does not ask again after the current version is accepted", () => {
    expect(needsRulesAcceptance({ has_accepted_rules: true, accepted_rules_version: 1 }, 1)).toBe(false);
  });

  it("asks again when the rules version changes", () => {
    expect(needsRulesAcceptance({ has_accepted_rules: true, accepted_rules_version: 1 }, 2)).toBe(true);
  });

  it("asks when acceptance has no recorded version", () => {
    expect(needsRulesAcceptance({ has_accepted_rules: true, accepted_rules_version: null }, 1)).toBe(true);
  });

  it("makes users wait 7 seconds before accepting", () => {
    expect(RULES_COUNTDOWN_SECONDS).toBe(7);
  });
  it("does not treat a future version as acceptance of the current rules", () => {
    expect(needsRulesAcceptance({ has_accepted_rules: true, accepted_rules_version: 999 }, 1)).toBe(true);
  });
});

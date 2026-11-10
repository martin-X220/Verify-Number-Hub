/** Bump this to make every user accept the rules again on their next visit. */
export const RULES_VERSION = 1;

/** Seconds the user must wait before the accept button unlocks. */
export const RULES_COUNTDOWN_SECONDS = 7;

export type RulesProfile = {
  has_accepted_rules?: boolean | null;
  accepted_rules_version?: number | null;
};

/** True until the user has accepted the current rules version. */
export function needsRulesAcceptance(profile: RulesProfile | null | undefined, version: number = RULES_VERSION): boolean {
  if (!profile) return false;
  return !profile.has_accepted_rules || (profile.accepted_rules_version ?? 0) < version;
}

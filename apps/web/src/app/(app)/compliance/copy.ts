/** The words of /compliance while the compliance review is switched off (lib/features.ts). */

export const COMPLIANCE_TITLE = 'Compliance review';
export const COMPLIANCE_SUB =
  'Your own promotions, checked against cited rules for your licence jurisdictions.';
export const COMPLIANCE_SUMMARY =
  'Compliance review will read the terms of your own promotions and check them against the rules of the regulators that license you, for example UKGC and MGA. It never checks a competitor.';
export const COMPLIANCE_POINTS = [
  'Reads your promotion terms and conditions, your privacy policy and the regulator documents for your licences.',
  'Flags every term that breaks a rule. Each flag names the rule and links to the regulator document it comes from.',
  'Shows clearly what could not be checked, so a missing check never looks like a pass.',
  'Checks your promotions again after every scan and when a rule changes.',
] as const;

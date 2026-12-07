/**
 * Product features switched off for the demo build (owner decision, 2026-12-07). The code stays in
 * place: a switched-off feature shows a "coming soon" page where it lives, and its inputs are not
 * asked for. Turn a switch back on to restore the feature as it was.
 */

/**
 * The compliance review of the operator's own promotions against regulator rules for their licence
 * jurisdictions (spec stage 12), with the licences it needs in onboarding. Off: /compliance says
 * what it will do, onboarding asks no licence, and the dashboard and scan screens do not report it.
 * The operator's own rules and the generation limits in Settings stay on: generation follows them.
 */
export const COMPLIANCE_REVIEW = false;

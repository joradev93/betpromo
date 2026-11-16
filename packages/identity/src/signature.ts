/**
 * Tier-2 structural signature (docs/promotion-identity.md, changed under G10): the normalised name
 * plus the vertical and comparison row of every component, in a fixed (sorted) order, so the
 * component order on the page does not matter.
 */
import type { Component, PromotionRecord } from '@betpromo/domain';
import { rowOf } from '@betpromo/domain';
import { normaliseName } from './normalise.ts';
import type { Observation } from './types.ts';

export function componentKey(component: Component): string {
  return `${component.vertical}/${rowOf(component.logic)}`;
}

export function signatureOf(observation: Observation): string {
  const keys = (observation.promotion?.components ?? []).map(componentKey).sort();
  return `${normaliseName(observation.name)}|${keys.join(',')}`;
}

/** A pair the user confirmed is NOT the same is never matched again, by any tier (decision 40). */
export const rejected = (record: PromotionRecord, obs: Observation): boolean =>
  record.rejected_matches.includes(signatureOf(obs));

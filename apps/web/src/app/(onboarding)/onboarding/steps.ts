/** The wizard's rules as pure functions over the draft (S10d spec §5.2). */
import { MVP_PRODUCTS, type Product } from '@betpromo/domain';
import { unstable_rethrow } from 'next/navigation';
import { normaliseCompetitor } from '@/onboarding/domain.ts';
import { type OnboardingDraft, clearDraft, saveDraft } from '@/onboarding/draft.ts';
import { normaliseLicence } from '@/onboarding/licences.ts';
import {
  CREATE_FAILED,
  DUPLICATE_COMPETITOR,
  DUPLICATE_LICENCE,
  LIMIT_REACHED,
  OWN_WEBSITE,
} from './copy.ts';

export type Step = OnboardingDraft['step'];
export type ExtensionView = 'checking' | 'connected' | 'missing' | 'not_chrome';
/** Whether a competitor domain is already learned; `unknown` until checked, or when the check failed. */
export type DomainStatus = 'ready' | 'new' | 'unknown';
export type Update = (change: (draft: OnboardingDraft) => OnboardingDraft) => void;

export function emptyDraft(now: Date): OnboardingDraft {
  return {
    version: 1,
    savedAt: now.toISOString(),
    step: 1,
    licences: [],
    products: [],
    files: [],
    competitors: [],
  };
}

/** `?step=` as a step: undefined when absent, step 1 when it is not a step. */
export function parseStep(raw: string | readonly string[] | undefined): Step | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined) return undefined;
  return value === '1' || value === '2' || value === '3' || value === '4' || value === '5'
    ? (Number(value) as Step)
    : 1;
}

export function profileComplete(draft: OnboardingDraft): boolean {
  return (
    (draft.company ?? '').trim() !== '' &&
    (draft.region ?? '').trim() !== '' &&
    draft.products.length > 0
  );
}

/** The requested step, or step 1 while step 1 (the only required one) is incomplete. */
export function allowedStep(requested: Step, draft: OnboardingDraft): Step {
  return profileComplete(draft) ? requested : 1;
}

/**
 * The step to show. An explicit `?step=` wins; without one a returning operator resumes at the
 * draft's saved step. Either way, never ahead of an incomplete step 1.
 */
export function startStep(requested: Step | undefined, draft: OnboardingDraft): Step {
  return allowedStep(requested ?? draft.step, draft);
}

export function toggleProduct(draft: OnboardingDraft, product: Product): OnboardingDraft {
  if (!(MVP_PRODUCTS as readonly Product[]).includes(product)) return draft;
  const products = draft.products.includes(product)
    ? draft.products.filter((p) => p !== product)
    : MVP_PRODUCTS.filter((p) => p === product || draft.products.includes(p));
  return { ...draft, products };
}

export function toggleLicence(draft: OnboardingDraft, licence: string): OnboardingDraft {
  return {
    ...draft,
    licences: draft.licences.includes(licence)
      ? draft.licences.filter((l) => l !== licence)
      : [...draft.licences, licence],
  };
}

/**
 * Adds a licence typed in "+ add". A known licence typed in another case ("ukgc") is stored as its
 * known code and so turns its toggle on: compliance matches jurisdictions exactly, and "ukgc" would
 * get no UKGC rule. Any other name is kept as typed, trimmed. A licence already held, in any case,
 * is refused.
 */
export function addLicence(
  draft: OnboardingDraft,
  typed: string,
): { ok: true; draft: OnboardingDraft } | { ok: false; message: string } {
  const licence = normaliseLicence(typed);
  if (draft.licences.some((l) => l.toLowerCase() === licence.toLowerCase()))
    return { ok: false, message: DUPLICATE_LICENCE };
  return { ok: true, draft: { ...draft, licences: [...draft.licences, licence] } };
}

/** Yes or Not yet; "Not yet" drops the promotions page so it cannot reach create. */
export function setHasWebsite(draft: OnboardingDraft, hasWebsite: boolean): OnboardingDraft {
  return hasWebsite ? { ...draft, hasWebsite } : { ...withoutPromotionsUrl(draft), hasWebsite };
}

export function withoutPromotionsUrl(draft: OnboardingDraft): OnboardingDraft {
  const copy = { ...draft };
  delete copy.promotionsUrl;
  return copy;
}

/** True when a promotions page was typed and it is not a website address. */
export function promotionsUrlError(draft: OnboardingDraft): boolean {
  const url = draft.promotionsUrl?.trim() ?? '';
  if (draft.hasWebsite !== true || url === '') return false;
  return !normaliseCompetitor(url).ok;
}

/** The domain of the operator's own promotions page, when there is one. */
export function ownDomain(draft: OnboardingDraft): string | undefined {
  if (draft.hasWebsite !== true || draft.promotionsUrl === undefined) return undefined;
  const own = normaliseCompetitor(draft.promotionsUrl);
  return own.ok ? own.domain : undefined;
}

export function addCompetitor(
  draft: OnboardingDraft,
  raw: string,
  limit: number,
): { ok: true; draft: OnboardingDraft } | { ok: false; message: string } {
  if (draft.competitors.length >= limit) return { ok: false, message: LIMIT_REACHED };
  const parsed = normaliseCompetitor(raw);
  if (!parsed.ok) return parsed;
  if (draft.competitors.some((c) => c.domain === parsed.domain))
    return { ok: false, message: DUPLICATE_COMPETITOR };
  if (ownDomain(draft) === parsed.domain) return { ok: false, message: OWN_WEBSITE };
  return {
    ok: true,
    draft: {
      ...draft,
      competitors: [...draft.competitors, { url: parsed.url, domain: parsed.domain }],
    },
  };
}

/** A file size for people: bytes under 1 KB, KB under 1 MB, MB with one decimal above. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${String(Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Saves the draft with the step shown, once the operator changed something, and never while create
 * runs: create clears the draft first, and nothing may write it back (spec §5.2, "Cleared after a
 * successful create"). True when it was saved.
 */
export function persistDraft(
  storage: Pick<Storage, 'setItem'>,
  draft: OnboardingDraft,
  step: Step,
  state: { readonly touched: boolean; readonly creating: boolean },
  now: Date,
): boolean {
  if (!state.touched || state.creating) return false;
  saveDraft(storage, { ...draft, step }, now);
  return true;
}

type CreateAction = (draft: OnboardingDraft) => Promise<{ ok: false; message: string } | undefined>;

/**
 * Runs the create action. The draft is cleared first: on success the action redirects (Next.js
 * rejects the call with its redirect error, re-thrown here), so the draft must already be gone.
 * On a refusal or a failed request the draft is saved back and the message returned.
 */
export async function createFromDraft(
  storage: Pick<Storage, 'setItem' | 'removeItem'>,
  draft: OnboardingDraft,
  create: CreateAction,
  now: Date,
): Promise<string | undefined> {
  clearDraft(storage);
  try {
    const result = await create(draft);
    if (result?.ok === false) {
      saveDraft(storage, draft, now);
      return result.message;
    }
    return undefined;
  } catch (error) {
    unstable_rethrow(error);
    saveDraft(storage, draft, now);
    return CREATE_FAILED;
  }
}

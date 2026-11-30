import { PRODUCTS, type Product } from '@betpromo/domain';
import { z } from 'zod';

/** The onboarding draft kept in localStorage (spec §5.2). Never a password, token or file bytes. */
export const DRAFT_KEY = 'betpromo.onboarding.v1';
export const DRAFT_DAYS = 3;

export const draftSchema = z.strictObject({
  version: z.literal(1),
  savedAt: z.iso.datetime(),
  step: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]),
  /** The furthest step the operator has opened; the stepper lets them open any step up to it. */
  reached: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)])
    .optional(),
  company: z.string().optional(),
  region: z.string().optional(),
  licences: z.array(z.string()),
  products: z.array(z.enum(PRODUCTS)),
  hasWebsite: z.boolean().optional(),
  promotionsUrl: z.string().optional(),
  files: z.array(z.strictObject({ id: z.string(), name: z.string(), size: z.number() })),
  competitors: z.array(z.strictObject({ url: z.string(), domain: z.string() })),
  extensionLater: z.boolean().optional(),
});

export type OnboardingDraft = z.infer<typeof draftSchema> & { products: Product[] };

type ReadStorage = Pick<Storage, 'getItem' | 'removeItem'>;

/** The saved draft, or undefined when absent, invalid or older than DRAFT_DAYS (then removed). */
export function loadDraft(storage: ReadStorage, now: Date): OnboardingDraft | undefined {
  let raw: string | null;
  try {
    raw = storage.getItem(DRAFT_KEY);
  } catch {
    return undefined;
  }
  if (raw === null) return undefined;
  let parsed: ReturnType<typeof draftSchema.safeParse>;
  try {
    parsed = draftSchema.safeParse(JSON.parse(raw));
  } catch {
    parsed = { success: false } as typeof parsed;
  }
  if (
    !parsed.success ||
    now.getTime() - Date.parse(parsed.data.savedAt) > DRAFT_DAYS * 86_400_000
  ) {
    clearDraft(storage);
    return undefined;
  }
  return parsed.data;
}

export function saveDraft(
  storage: Pick<Storage, 'setItem'>,
  draft: OnboardingDraft,
  now: Date,
): void {
  try {
    storage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, savedAt: now.toISOString() }));
  } catch {
    // Storage full or blocked: the draft is a convenience, not required.
  }
}

export function clearDraft(storage: Pick<Storage, 'removeItem'>): void {
  try {
    storage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing to clear.
  }
}

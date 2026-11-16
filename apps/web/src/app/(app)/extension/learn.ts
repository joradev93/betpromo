/** The message that starts a reconnaissance (S07 gate G4; the full capture UI is S10d). */
import type { Product } from '@betpromo/domain';

export interface ReconMessage {
  readonly type: 'recon';
  readonly url: string;
  readonly products: readonly Product[];
  readonly app_origin: string;
}

export type ReconRequest =
  | { readonly ok: true; readonly message: ReconMessage }
  | { readonly ok: false; readonly error: string };

export function reconMessage(
  url: string,
  products: readonly Product[],
  appOrigin: string,
): ReconRequest {
  const address = url.trim();
  let valid = false;
  try {
    const u = new URL(address);
    valid = (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.');
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, error: 'Enter the full address, starting with https://' };
  if (products.length === 0) return { ok: false, error: 'Choose at least one product' };
  return { ok: true, message: { type: 'recon', url: address, products, app_origin: appOrigin } };
}

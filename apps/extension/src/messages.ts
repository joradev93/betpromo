/**
 * Messages between the web app and the extension (externally_connectable, D9). Everything that
 * arrives from a page is validated here before anything is done with it.
 */
import { PRODUCTS } from '@betpromo/domain';
import { z } from 'zod';

const httpUrl = z.string().refine((s) => {
  try {
    const u = new URL(s);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}, 'must be an http(s) URL');

const appMessage = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('ping') }),
  // Reloads the extension from its folder: picks up a new unpacked build (G4, development).
  z.strictObject({ type: z.literal('reload') }),
  z.strictObject({
    type: z.literal('recon'),
    url: httpUrl,
    products: z.array(z.enum(PRODUCTS)).min(1),
    app_origin: httpUrl,
  }),
  z.strictObject({ type: z.literal('recon_status'), run_id: z.string().min(1).max(100) }),
]);

export type AppMessage = z.infer<typeof appMessage>;

export type RunState =
  | { readonly state: 'running'; readonly log: readonly string[] }
  | { readonly state: 'done'; readonly log: readonly string[]; readonly domain: string }
  | { readonly state: 'failed'; readonly log: readonly string[]; readonly reason: string };

export type ExtensionReply =
  | { readonly type: 'pong'; readonly version: string }
  | { readonly type: 'reloading' }
  | { readonly type: 'recon_started'; readonly run_id: string }
  | ({ readonly type: 'recon_status' } & RunState)
  | { readonly type: 'error'; readonly reason: string };

export function parseAppMessage(input: unknown): AppMessage | undefined {
  const result = appMessage.safeParse(input);
  return result.success ? result.data : undefined;
}

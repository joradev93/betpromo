/**
 * Is the BetPromoAI extension installed, and is this Google Chrome (decision 7; owner decision D9)?
 * The page pings the extension by its pinned id; no answer within the timeout means missing.
 */

export type Support = 'chrome' | 'not_chrome';
export type Detection =
  { readonly state: 'installed'; readonly version: string } | { readonly state: 'missing' };

export interface NavigatorLike {
  readonly userAgent: string;
  readonly userAgentData?: { readonly brands: readonly { readonly brand: string }[] };
}

export type SendMessage = (
  extensionId: string,
  message: unknown,
  reply: (response: unknown) => void,
) => void;

export function browserSupport(nav: NavigatorLike): Support {
  if (nav.userAgentData !== undefined) {
    return nav.userAgentData.brands.some((b) => b.brand === 'Google Chrome')
      ? 'chrome'
      : 'not_chrome';
  }
  const ua = nav.userAgent;
  return /Chrome\//.test(ua) && !/Edg\/|OPR\/|Brave|Firefox\//.test(ua) ? 'chrome' : 'not_chrome';
}

export function detectExtension(
  send: SendMessage | undefined,
  extensionId: string,
  timeoutMs = 1500,
): Promise<Detection> {
  if (send === undefined) return Promise.resolve({ state: 'missing' });
  return new Promise((resolve) => {
    let settled = false;
    const finish = (d: Detection): void => {
      if (settled) return;
      settled = true;
      resolve(d);
    };
    setTimeout(() => finish({ state: 'missing' }), timeoutMs);
    try {
      send(extensionId, { type: 'ping' }, (response) => {
        const r = response as { type?: unknown; version?: unknown } | undefined;
        if (r?.type === 'pong' && typeof r.version === 'string')
          finish({ state: 'installed', version: r.version });
        else finish({ state: 'missing' });
      });
    } catch {
      finish({ state: 'missing' });
    }
  });
}

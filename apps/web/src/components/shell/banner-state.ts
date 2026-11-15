import { cookies } from 'next/headers';
import { bannerCookieName } from './banner-cookie.ts';

/** Whether this browser session dismissed the banner (server side, so the first paint is right). */
export async function isBannerDismissed(id: string): Promise<boolean> {
  return (await cookies()).get(bannerCookieName(id))?.value === 'dismissed';
}

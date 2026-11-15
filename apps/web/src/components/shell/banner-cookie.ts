/**
 * The session cookie that records a dismissed sub-header banner (no Expires: it ends with the
 * browser session). Shared by the server (`banner-state.ts`) and the client banner.
 */
export const bannerCookieName = (id: string): string => `banner-${id}`;

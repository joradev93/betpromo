/**
 * Vertical scoping of tabs (D7, decision 18): a tab of a vertical the operator does not run is
 * never opened, and is recorded with the reason. A tab that names no vertical is read as multi.
 */
import type { Vertical } from '@betpromo/domain';
import type { SiteManifest } from '@betpromo/manifest';
import { verticalOf } from '@betpromo/manifest';
import { inFurniture } from './dom.ts';

export interface Tab {
  readonly label: string;
  readonly href?: string;
}

function verticalOfUrl(href: string | undefined): Vertical | undefined {
  if (href === undefined) return undefined;
  try {
    const url = new URL(href, 'https://x.invalid');
    const words = [...url.searchParams.values(), ...url.pathname.split('/')].join(' ');
    return verticalOf(words.replace(/[-_]/g, ' '));
  } catch {
    return undefined;
  }
}

export function scopeTabs(
  tabs: readonly Tab[],
  active: ReadonlySet<Vertical>,
): { read: (Tab & { vertical: Vertical })[]; skipped: SiteManifest['skipped'] } {
  const read: (Tab & { vertical: Vertical })[] = [];
  const skipped: SiteManifest['skipped'] = [];
  for (const tab of tabs) {
    const vertical = verticalOf(tab.label) ?? verticalOfUrl(tab.href) ?? 'multi';
    if (active.has(vertical)) read.push({ ...tab, vertical });
    else skipped.push({ label: tab.label, vertical, reason: 'inactive_vertical' });
  }
  return { read, skipped };
}

/** What the content script knows of an element that might be a tab. */
export interface TabElement {
  readonly label: string;
  readonly href?: string;
  readonly chain: readonly string[];
  readonly role_tab: boolean;
  readonly visible: boolean;
}

const samePage = (href: string, listUrl: string): boolean => {
  try {
    const a = new URL(href, listUrl);
    const b = new URL(listUrl);
    return (
      a.origin === b.origin && a.pathname.replace(/\/+$/, '') === b.pathname.replace(/\/+$/, '')
    );
  } catch {
    return false;
  }
};

/**
 * The tabs of the list (C4): `role="tab"` elements when the page has them, else elements named
 * after a vertical. Never site navigation (header, menu, aside), never hidden, and never a link
 * that leaves the list page — clicking one would leave the page being learned.
 */
export function tabCandidates(elements: readonly TabElement[], listUrl: string): Tab[] {
  const usable = elements.filter(
    (e) =>
      e.visible &&
      e.label !== '' &&
      e.label.length <= 30 &&
      !inFurniture(e.chain) &&
      (e.href === undefined || samePage(e.href, listUrl)),
  );
  const roleTabs = usable.filter((e) => e.role_tab);
  const picked =
    roleTabs.length >= 2 ? roleTabs : usable.filter((e) => verticalOf(e.label) !== undefined);
  const seen = new Set<string>();
  return picked.flatMap((e) => {
    if (seen.has(e.label)) return [];
    seen.add(e.label);
    return [e.href === undefined ? { label: e.label } : { label: e.label, href: e.href }];
  });
}

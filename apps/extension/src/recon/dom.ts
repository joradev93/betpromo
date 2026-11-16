/**
 * Stable descriptions of where a link sits in the page, shared by the content script (live DOM)
 * and the tests (node-html-parser). Build-specific class names (CSS-module hashes, CSS-in-JS
 * names) are dropped so a rule learned today still matches after the site's next deploy.
 */

export interface ElementLike {
  readonly tag: string;
  readonly classes: readonly string[];
  readonly parent: ElementLike | undefined;
}

const MODULE_HASH = /__([A-Za-z0-9_-]{5})$/;
const CSS_IN_JS = /^(css|sc|jsx|emotion|styled)-[A-Za-z0-9_-]+$/;
const JUNK = new Set(['undefined', 'null', 'true', 'false']);

export function stableClasses(classes: readonly string[]): string[] {
  return classes.filter((c) => {
    if (c === '' || JUNK.has(c) || CSS_IN_JS.test(c) || !/[a-z]/i.test(c)) return false;
    const hash = MODULE_HASH.exec(c)?.[1];
    return hash === undefined || !/[A-Z0-9_-]/.test(hash);
  });
}

export function tokenOf(el: ElementLike): string {
  return [el.tag, ...stableClasses(el.classes)].join('.');
}

/** Tokens of the ancestors of `el` (not `el` itself), nearest first, stopping at body. */
export function chainOf(el: ElementLike, depth = 16): string[] {
  const out: string[] = [];
  for (let p = el.parent; p !== undefined && out.length < depth; p = p.parent) {
    if (p.tag === 'body' || p.tag === 'html') break;
    out.push(tokenOf(p));
  }
  return out;
}

/** Site furniture: a link inside one of these is navigation, never a promotion card. */
const FURNITURE_TAG = /^(nav|header|footer|aside)(\.|$)/;
const FURNITURE_WORD =
  /(^|[._-])(footer|header|nav|navbar|navigation|menu|breadcrumbs?|sidebar|aside)([._-]|$)/;

/** camelCase and PascalCase class names split into words: asideMenu → aside-menu. */
const words = (cls: string): string => cls.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** A state class (hasLeftMenu, is-menu-open, with-header) describes the page, not an area of it. */
const STATE_CLASS = /^(has|is|with|without|no|show|hide|open|closed)([-_A-Z]|$)/;

export function inFurniture(chain: readonly string[]): boolean {
  return chain.some((t) => {
    const [tag = '', ...classes] = t.split('.');
    return (
      FURNITURE_TAG.test(tag) ||
      classes.some((c) => !STATE_CLASS.test(c) && FURNITURE_WORD.test(words(c)))
    );
  });
}

/**
 * Which open dialog holds the list, if any (G4: adjarabet shows its promotions in a dialog over a
 * busy home page). A visible dialog with at least two pictures; -1 means read the whole page.
 */
export function pickScope(
  dialogs: readonly { readonly visible: boolean; readonly images: number }[],
): number {
  return dialogs.findIndex((d) => d.visible && d.images >= 2);
}

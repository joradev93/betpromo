/**
 * WCAG 2.2 contrast maths for the token tests (design brief §10): relative luminance, alpha
 * compositing and the contrast ratio. Colours are `#RRGGBB` or `rgba(r, g, b, a)` as written in
 * tokens.css.
 */
export type Rgba = readonly [number, number, number, number];

export function parseColour(colour: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(colour.trim());
  if (hex?.[1] !== undefined) {
    const n = Number.parseInt(hex[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(colour.trim());
  if (rgba === null) throw new Error(`cannot parse ${colour}`);
  return [Number(rgba[1]), Number(rgba[2]), Number(rgba[3]), Number(rgba[4])];
}

/** `top` painted over an opaque `under`. */
export function over(top: Rgba, under: Rgba): Rgba {
  const a = top[3];
  const mix = (i: 0 | 1 | 2): number => top[i] * a + under[i] * (1 - a);
  return [mix(0), mix(1), mix(2), 1];
}

function luminance(c: Rgba): number {
  const lin = (v: number): number => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
}

/** The contrast ratio of `fg` on the opaque `bg`; a translucent `fg` is composited first. */
export function contrastRatio(fg: string, bg: string): number {
  const under = parseColour(bg);
  const top = over(parseColour(fg), under);
  const [hi, lo] = [luminance(top), luminance(under)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

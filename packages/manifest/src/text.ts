/** Plain text of a short label or name that may carry HTML (endpoint fields, link text). */

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decode(entity: string, body: string): string {
  if (body.startsWith('#')) {
    const code =
      body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
    return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  }
  return ENTITIES[body] ?? entity;
}

export function labelText(value: string): string {
  return (
    value
      .replace(/<[^>]*>/g, ' ')
      .replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-z]+);?/g, (entity, body: string) =>
        decode(entity, body),
      )
      // Icon-font glyphs (Unicode private use area) are not text.
      .replace(/[\uE000-\uF8FF]/g, ' ')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

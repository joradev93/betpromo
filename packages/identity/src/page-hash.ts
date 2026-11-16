/**
 * Page-text hash (owner decision D11, 2026-11-16): the same hash as last time means the page text
 * did not change, so the AI is not called and the stored result is carried forward.
 *
 * The hash covers the cleaned text the parser reads (reduceHtml), never the raw HTML, which
 * changes on every load. Lines that change on their own (clocks, timestamps, countdowns) are
 * removed first. Rule: remove only lines that cannot carry a promotion term; when unsure, keep
 * the line. A changed hash costs one AI call; a wrong "unchanged" hides a real change.
 *
 * Known limits: an offer shown only in an image changes the hash only when the image name or alt
 * text changes; a page full of live data (adjarabet's home-page modal: odds, jackpots, winners)
 * hashes differently on every scan; a different hash does not prove a promotion changed.
 */
import { createHash } from 'node:crypto';
import { reduceHtml } from '@betpromo/parser';
import { stableStringify } from './stable-json.ts';

/**
 * A ticking clock has seconds or a time-zone suffix ("15:39:30 GMT+4", "00:43:36"). A bare "20:00"
 * can be a draw time, and a labelled date without seconds ("Ends: 2026-11-30 23:59") is a term:
 * both stay (final review, 2026-11-16).
 */
const CLOCK = /^\d{1,2}:\d{2}(?::\d{2}(?:\s*GMT[+-]\d{1,2})?|\s*GMT[+-]\d{1,2})$/;
const TIMESTAMP = /^(?:\p{L}+:\s*)?\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/u;
const UNIT_WORDS = [
  'օր',
  'ժամ',
  'րոպե',
  'վայրկյան',
  'day',
  'days',
  'hour',
  'hours',
  'min',
  'mins',
  'minute',
  'minutes',
  'sec',
  'secs',
  'second',
  'seconds',
  'jour',
  'jours',
  'heure',
  'heures',
  'seconde',
  'secondes',
];
const UNIT = `(?:${UNIT_WORDS.join('|')}|d|h|m|s)`;
/** Two or more "number unit" groups on one line: "16 օր 11 ժամ", "2d 4h 10m". */
const ONE_LINE_COUNTDOWN = new RegExp(`^\\d{1,3}\\s*${UNIT}(?:\\s+\\d{1,3}\\s*${UNIT})+$`, 'iu');
const BARE_NUMBER = /^\d{1,3}$/;
const isUnitWord = (line: string): boolean => UNIT_WORDS.includes(line.toLowerCase());

export function stripVolatile(text: string): string {
  const lines = text.split('\n').map((l) => l.trim());
  const keep = lines.map(
    (l) => !CLOCK.test(l) && !TIMESTAMP.test(l) && !ONE_LINE_COUNTDOWN.test(l),
  );
  // A countdown split over lines: a run of bare numbers and unit words with two or more units.
  let start = 0;
  while (start < lines.length) {
    const isPart = (l: string) => BARE_NUMBER.test(l) || isUnitWord(l);
    if (!isPart(lines[start] ?? '')) {
      start += 1;
      continue;
    }
    let end = start;
    while (end < lines.length && isPart(lines[end] ?? '')) end += 1;
    const units = lines.slice(start, end).filter(isUnitWord).length;
    if (units >= 2) for (let i = start; i < end; i += 1) keep[i] = false;
    start = end;
  }
  return text
    .split('\n')
    .filter((_, i) => keep[i])
    .join('\n');
}

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

export function pageTextHash(html: string): string {
  return sha256(stripVolatile(reduceHtml(html)));
}

/** A list endpoint's JSON, keys sorted. Volatile JSON fields are not removed (none seen yet). */
export function endpointTextHash(json: unknown): string {
  return sha256(stableStringify(json));
}

/**
 * Every string of the sources screen `/scan/sources` (S10d spec §5.5, §7). The forbidden-claims
 * test reads this file. Own sources are not parsed in S10d, so they only ever wait (owner
 * decision O4).
 */
export const SOURCES_TITLE = 'Reading your sources';
/** The header link back to the capture screen `/scan`. */
export const CAPTURE_LINK = 'Back to your first scan';
export const activeVerticalsLine = (labels: readonly string[]): string =>
  `Active verticals — ${labels.join(' and ')}`;
export const NO_SOURCES = 'No sources yet.';
export const NOT_READ_YET = 'not read yet';
export const NOT_COUNTED = 'not counted';

export const STATUS_LABEL = { read: 'Read', waiting: 'Waiting' } as const;
export const KIND_LABEL = {
  website: 'Your website',
  document: 'Your document',
  competitor: 'Competitor',
} as const;

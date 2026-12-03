/**
 * The words of "Your draft" and "Generate" on /compare (backlog items 8 and 9). Plain user words
 * only: no field keys, no technical terms.
 */

export const DRAFT_COLUMN = 'Your draft';
/** A promotion on a line only as one option the player picks (user test 8). */
export const ONE_OPTION = 'one option: the player picks one';
export const GENERATE = 'Generate';
export const NO_DRAFT = 'no draft yet';
export const OPEN_IN_GENERATOR = 'Open in generator';

/** The Generate button's name: it says which line it drafts for. */
export const generateLabel = (line: string): string => `Generate a draft for ${line}`;
/** A draft's button: its visible name first, then which line it is the draft of. */
export const draftLabel = (name: string, line: string): string =>
  `${name} — your draft for ${line}`;
/** Under the drawer's title. */
export const draftOf = (line: string): string => `Your draft for ${line}`;

export const GENERATE_LINE_FAILED = 'The draft could not be made. Reload the page and try again.';
export const NOT_A_GAP =
  'This line is not a gap any more, so no draft was made. Reload the page to see the latest comparison.';
/** Shown under the table when Generate failed: the line and why, in plain words. */
export const generateFailed = (line: string, message: string): string => `${line}: ${message}`;

export const ALREADY_DRAFTED = 'This line already has a draft. Open it to change it.';

/**
 * The words of "Your draft" and "Generate" on /compare (backlog items 8 and 9). Plain user words
 * only: no field keys, no technical terms.
 */

export const DRAFT_COLUMN = 'Your draft';
/** A promotion on a line only as one option the player picks (user test 8). */
export const ONE_OPTION = 'one option: the player picks one';
/** The short tag in a cell; ONE_OPTION is its full text, on hover (owner request, 2026-12-08). */
export const OPTION_TAG = 'option';
/**
 * A cell's badge (owner request, 2026-12-08): how many promotions a party has on the line, or none.
 * A covered cell whose promotions are not known says "offered": no count is claimed.
 */
export const NO_OFFER = 'no offer';
export const OFFERED = 'offered';
export const offerCount = (count: number): string =>
  `${String(count)} ${count === 1 ? 'offer' : 'offers'}`;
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

/** The last column's header, for screen readers only: each row's gap / matched / only you badge. */
export const STATUS_COLUMN = 'Status';

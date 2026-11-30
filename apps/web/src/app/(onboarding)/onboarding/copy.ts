/**
 * Every string of the onboarding wizard (S10d spec §5.2, §7). Headings and sub-lines are the
 * design brief §8 copy samples 1–5. The forbidden-claims test reads this file.
 */
import type { Product } from '@betpromo/domain';
import { MAX_UPLOAD_FILES, MAX_UPLOAD_MB } from '@/uploads/limits.ts';

export const STEP_COUNT = 5;
/** The stepper's names, step 1 to 5. */
export const STEP_NAMES = ['Profile', 'Your site', 'Competitors', 'Extension', 'Review'] as const;
/** Read after each step name by screen readers. */
export const STEP_STATE_LABEL: Readonly<Record<'current' | 'done' | 'skipped' | 'todo', string>> = {
  current: 'current step',
  done: 'done',
  skipped: 'skipped',
  todo: 'not done yet',
};
export const stepLabel = (step: number): string => `Step ${String(step)} of ${String(STEP_COUNT)}`;

export const BACK = 'Back';
export const CONTINUE = 'Continue';
export const CONTINUE_TO_REVIEW = 'Continue to review';
export const EDIT = 'Edit';
export const REMOVE = 'Remove';
export const ADD = 'Add';

// Step 1 — profile
export const PROFILE_TITLE = 'Set up your workspace';
export const PROFILE_SUB =
  'A few details help us tailor compliance checks and promotion suggestions to your market.';
export const COMPANY_LABEL = 'Company name';
export const COMPANY_REQUIRED = 'Enter your company name.';
export const REGION_LABEL = 'Primary region';
export const REGION_REQUIRED = 'Enter your primary region.';
export const LICENCES_LABEL = 'Licences';
export { KNOWN_LICENCES } from '@/onboarding/licences.ts';
export const ADD_LICENCE = '+ add';
export const OTHER_LICENCE_LABEL = 'Other licence';
export const DUPLICATE_LICENCE = 'This licence is already in the list.';
export const PRODUCTS_LABEL = 'What does your site offer?';
export const PRODUCT_LABEL: Readonly<Record<Product, string>> = {
  sports_betting: 'Sports betting',
  casino: 'Casino',
  live_casino: 'Live casino',
  poker: 'Poker',
  bingo: 'Bingo',
};

// Step 2 — your setup
export const SETUP_TITLE = 'Tell us about your site';
export const SETUP_SUB = "All optional. If you're still planning your site, skip straight through.";
export const WEBSITE_QUESTION = 'Do you already have a website?';
export const WEBSITE_YES = "Yes, it's live";
export const WEBSITE_NOT_YET = "Not yet — I'm planning one";
export const PROMOTIONS_URL_LABEL = 'Promotions page — optional';
export const PROMOTIONS_URL_INVALID = 'This is not a website address.';
export const DOCUMENTS_LABEL = 'Existing promotion documents — optional';
export const CHOOSE_FILES = 'Choose files';
export const UPLOAD_LIMITS = `Up to ${String(MAX_UPLOAD_FILES)} files, ${String(MAX_UPLOAD_MB)} MB each. PDF, DOCX, TXT, CSV or XLSX.`;
export const UPLOAD_NOTHING_READ = 'Files are only stored here. Nothing is read at this step.';
export const UPLOADING = 'Uploading';
export const TOO_MANY_FILES = `Only ${String(MAX_UPLOAD_FILES)} files can be added.`;
export const UPLOAD_FAILED = 'The file could not be uploaded. Try again.';

// Step 3 — competitors
export const COMPETITORS_TITLE = 'Add competitors to monitor';
const NUMBER_WORD = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
];
export const competitorsSub = (limit: number): string =>
  `Paste promotion page URLs. Up to ${NUMBER_WORD[limit] ?? String(limit)}.`;
export const COMPETITOR_URL_LABEL = 'Competitor promotions page';
export const URL_PLACEHOLDER = 'https://…';
export const countOfLimit = (count: number, limit: number): string =>
  `${String(count)} of ${String(limit)}`;
export const usedLine = (count: number, limit: number): string =>
  `${countOfLimit(count, limit)} used`;
export const READY_TO_SCAN = 'ready to scan';
export const NEW_SITE = 'new site';
export const DUPLICATE_COMPETITOR = 'This competitor is already in the list.';
export const OWN_WEBSITE = 'This is your own website.';
export const LIMIT_REACHED = 'The competitor limit is reached. Remove one to add another.';
export const COMPETITOR_REQUIRED = 'Add at least one competitor to continue.';

// Step 4 — extension
export const EXTENSION_TITLE = 'Install the browser extension';
export const EXTENSION_SUB =
  'Some competitor sites block automated readers. The extension reads them in your own browser, so they work like any other site.';
export const EXTENSION_CONNECTED = 'Extension detected — connected';
export const EXTENSION_WAITING =
  'This page notices the install by itself. Keep it open while you follow the steps.';
export const NOT_CHROME =
  'The extension works in Google Chrome only. Open this page in Chrome to install it.';
export const DOWNLOAD_EXTENSION = 'Download extension';
export const CHROME_WEB_STORE = 'Chrome Web Store';
export const GUIDE_STEPS = [
  'Download the extension and unzip it into a folder you will keep.',
  'Open chrome://extensions in a new tab.',
  'Switch on Developer mode, top right.',
  'Click Load unpacked and choose the unzipped folder.',
] as const;
/** Chrome blocks web pages from opening chrome:// pages, so the address is copied instead. */
export const EXTENSIONS_PAGE = 'chrome://extensions';
export const COPY_ADDRESS = 'Copy address';
export const ADDRESS_COPIED = 'Copied. Paste it into a new tab.';
export const LATER_LINE =
  "Sites that block automated readers can't be read until the extension is installed.";
export const DO_LATER = "I'll do this later";

// Step 5 — review
export const REVIEW_TITLE = 'Review your setup';
export const REVIEW_SUB = 'Check everything before we create your project.';
export const ROW_COMPANY = 'Company';
export const ROW_REGION = 'Region';
export const ROW_LICENCES = 'Licences';
export const ROW_PRODUCTS = 'Products';
export const ROW_SOURCES = 'Your sources';
export const ROW_COMPETITORS = 'Competitors';
export const ROW_EXTENSION = 'Extension';
export const NO_LICENCES = 'No licence added';
export const NO_WEBSITE = 'No website yet';
export const WEBSITE_NOT_ANSWERED = 'Website not answered';
export const WEBSITE_WITHOUT_PAGE = 'Website, no promotions page given';
export const NO_DOCUMENTS = 'No documents';
export const NO_COMPETITORS = 'No competitors yet';
export const EXTENSION_ROW: Readonly<
  Record<'checking' | 'connected' | 'missing' | 'not_chrome', string>
> = {
  checking: 'Checking',
  connected: 'Connected',
  missing: 'Not installed',
  not_chrome: 'Not installed (Google Chrome only)',
};
export const DRAFT_NOTE = 'Saved on this device for 3 days.';
export const CREATE_CTA = 'Create project and start generating';
export const CREATE_FAILED = 'The project was not created. Try again.';
export const CREATING_TITLE = 'Creating your project';
export const CREATED_TITLE = 'Your project is ready';
export const CREATED_NEXT = 'Next, set up your first scan.';
export const GO_TO_SCAN = 'Go to your first scan';
// The lines of the create screen: each is work the create action does.
export const CREATE_LINE_PROFILE = 'Saving your company profile';
export const CREATE_LINE_SOURCES = 'Saving your sources';
export const createLineCompetitors = (count: number): string =>
  `Adding ${String(count)} ${count === 1 ? 'competitor' : 'competitors'}`;
export const CREATE_LINE_SCAN = 'Preparing your first scan';

export const LOG_OUT = 'Log out';

import type { Product } from '@betpromo/domain';
import { PRODUCT_LABEL } from '../../(onboarding)/onboarding/copy.ts';

export { PRODUCT_LABEL };

export const SETTINGS_TITLE = 'Settings';
export const SETTINGS_SUB =
  'What your site offers, the competitors you monitor and your own compliance rules.';

// Products (spec stage 02, decision 24)
export const PRODUCTS_TITLE = 'Products';
export const PRODUCTS_SUB =
  'Only these product types are read, compared and checked. When you add one, your competitors need a new scan for it.';
export const SAVE = 'Save';
export const SAVING = 'Saving…';
export const SAVED = 'Saved.';
export const PRODUCTS_REQUIRED = 'Choose at least one product type.';
export const PRODUCTS_FAILED = 'The products could not be saved. Try again.';

// Competitors
export const COMPETITORS_TITLE = 'Competitors';
export const COMPETITORS_SUB =
  'The competitor promotion pages you monitor. A new one is learned and read on the next scan.';
export const NO_COMPETITORS = 'No competitors yet.';
export const ADD_COMPETITOR = 'Add competitor';
export const ADD_DIALOG_TITLE = 'Add a competitor';
export const addDialogSub = (count: number, limit: number): string =>
  `Paste the competitor's promotions page. ${String(count)} of ${String(limit)} used.`;
export const usedLine = (count: number, limit: number): string =>
  `${String(count)} of ${String(limit)} used`;
export const COMPETITOR_URL_LABEL = 'Competitor promotions page';
export const URL_PLACEHOLDER = 'https://…';
export const ADD = 'Add';
export const ADDING = 'Adding…';
export const CANCEL = 'Cancel';
export const LIMIT_REACHED = 'The competitor limit is reached.';
export const DUPLICATE_COMPETITOR = 'This competitor is already in the list.';
export const OWN_WEBSITE = 'This is your own website.';
export const ADD_FAILED = 'The competitor could not be added. Try again.';

// Removing a competitor (decisions 22 and 25)
export const REMOVE = 'Remove';
export const removeTitle = (domain: string): string => `Remove ${domain}?`;
export const REMOVE_DESCRIPTION =
  'Deleted for good: its promotions, the changes recorded for them, its saved pages and its nightly scan records. The log of your past scans keeps its entries.';
export const NEVER_SCANNED = 'It has not been scanned yet, so it has no history.';
export const NOT_SCANNED_YET = 'not scanned yet';
export const PROMOTIONS_TRACKED = 'Promotions tracked';
export const CHANGES_RECORDED = 'Changes recorded';
export const HISTORY_SINCE = 'History since';
export const REMOVE_CONFIRM = 'Remove competitor';
export const REMOVE_FAILED = 'The competitor could not be removed. Try again.';
export const REMOVE_WHILE_SCANNING = 'A scan is running. Remove the competitor after it ends.';

// The operator's own compliance rules
export const RULES_TITLE = 'Your compliance rules';
export const RULES_SUB =
  "Your own rules, from a policy document or simply how you work. They are checked against your own promotions only, never a competitor's.";
/** A product taken out of the mix after a rule was scoped to it: still on the rule, by name. */
export const noLongerOffered = (label: string): string => `${label} (no longer in your products)`;
export const UNREADABLE_RULE = 'This rule could not be read, so it is not checked.';
export const UNREADABLE_RULE_HINT = 'Delete it and add it again.';
export const DELETE_UNREADABLE_DESCRIPTION =
  'It is not checked now. Deleting it removes it for good.';
export const RULES_EMPTY_TITLE = 'You have no rules of your own yet.';
export const RULES_EMPTY_TEXT =
  'A rule says what your promotions must or must not do, for example "We never exceed 35x wagering". When you save it, your own promotions are checked against it at once, never a competitor\'s. Every flag it raises names the rule, and links to your policy document when you give one.';
export const ADD_RULE = 'Add rule';
export const ADD_RULE_TITLE = 'Add a compliance rule';
export const EDIT_RULE_TITLE = 'Change this rule';
export const RULE_FORM_SUB =
  'The rule is checked against your own promotions as soon as you save it.';
export const EDIT = 'Edit';
export const DELETE = 'Delete';
export const RULE_COLUMNS = ['Rule', 'Kind', 'Products', 'Severity', 'Policy document'] as const;
export const ALL_PRODUCTS = 'All products';
export const SOME_PRODUCTS = 'Only these products';
export const SEVERITY_TITLE = 'If a promotion breaks it';
export const KIND_FIELD = 'Kind of rule';
export const RULE_TEXT_FIELD = 'The rule in your words';
export const MAX_FIELD = 'Highest wagering allowed';
export const MAX_HINT = 'A number only, for example 35 for 35x.';
/** Shown next to the highest wagering input: the unit is never typed. */
export const MAX_UNIT = 'x';
export const BASIS_FIELD = 'Wagering counted on';
export const SCOPE_FIELD = 'Where the limit applies';
export const SCOPE_HINT =
  'Not set: each part of the offer and the whole offer are both checked. If they disagree, the promotion shows as not checked.';
export const FIELDS_FIELD = 'What the terms must state';
export const FIELDS_HINT = 'Every item you choose must be stated.';
export const PHRASES_FIELD = 'Words and phrases';
export const PHRASES_HINT =
  'One per line. Each one is found as whole words, in any letter case, in the text of your promotions.';
export const IF_FIELD = 'If the terms state';
export const IF_PLACEHOLDER = 'Choose…';
export const THEN_FIELD = 'Then they must also state';
export const THEN_HINT = 'Any one of these is enough.';
export const PRODUCTS_FIELD = 'Products';
export const DOCUMENT_FIELD = 'Policy document (optional)';
export const DOCUMENT_PLACEHOLDER = 'Acme promotional policy v3';
export const URL_FIELD = 'Link (optional)';
export const POLICY_HINT =
  'Leave both empty if the rule is simply how you work. A flag then names the rule, who added it and when.';
/** The citation column of a rule written in no policy document. */
export const NO_POLICY_DOCUMENT = 'No policy document';
export const SAVE_RULE = 'Save rule';
export const deleteRuleTitle = (id: string): string => `Delete rule ${id}?`;
export const DELETE_RULE_DESCRIPTION =
  'Your promotions are checked again without it. Flags it raised go away.';
export const DELETE_RULE_CONFIRM = 'Delete rule';
export const RULE_ID = 'Rule';
export const RULE_KIND = 'Kind';
export const RULE_SAVE_FAILED = 'The rule could not be saved. Check the form and try again.';
export const RULE_DELETE_FAILED = 'The rule could not be deleted. Try again.';
export const RULE_GONE = 'This rule no longer exists. Reload the page.';
export const RULE_NOT_RECHECKED =
  'Saved. Your promotions could not be checked again yet, so they show as not checked.';

export const SIGNED_OUT = 'You are signed out. Sign in again.';
export const NO_PROJECT = 'There is no project yet.';

// The re-scan banner (spec stage 02): it names the products that were added.
const names = (products: readonly Product[]): string => {
  const labels = products.map((p) => PRODUCT_LABEL[p]);
  if (labels.length <= 1) return labels[0] ?? '';
  return `${labels.slice(0, -1).join(', ')} and ${labels[labels.length - 1] ?? ''}`;
};
export const rescanLine = (products: readonly Product[]): string =>
  `You added ${names(products)}. Your competitors haven't been read for ${names(products).toLowerCase()} promotions yet — comparisons will be incomplete until they are.`;
export const RESCAN_ALL = 'Re-scan all';

/** The same warning inline on /compare, above the table of a vertical of an added product. */
export const rescanTableLine = (product: Product): string =>
  `Your competitors haven't been read for ${PRODUCT_LABEL[product].toLowerCase()} promotions yet — this comparison is incomplete until they are.`;

export const STANCE_TITLE = 'Counter-offer stance';
export const STANCE_SUB =
  'How far a generated draft leans against what your competitors offer on its line.';
export const STANCE_FAILED = 'The stance could not be saved. Try again.';

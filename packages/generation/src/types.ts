/**
 * Shared shapes of generation and chat (S09; decisions 31, 32). A generated promotion is a plain
 * `ParsedPromotion` (the domain contract is strict, so nothing extra can live inside it); what makes
 * it "generated" — its origin and the reason behind every value — is stored beside it.
 */
import type { Form, Presence } from '@betpromo/compare';
import type { Ruleset } from '@betpromo/compliance';
import type { LogicQuestion, ParsedPromotion, RuleRowId, Vertical } from '@betpromo/domain';

export type Stance = 'aggressive' | 'conservative';

/** The settings row above the one "Generate promotions" button (decision 31). */
export interface GenerationSettings {
  /** How many promotions, at most. */
  readonly count: number;
  /** Which verticals: a subset of the operator's active verticals, never `multi`. */
  readonly verticals: readonly Vertical[];
  readonly stance: Stance;
}

export interface CompetitorPromotion {
  /** The competitor promotion's permanent id (docs/promotion-identity.md). */
  readonly id: string;
  readonly promotion: ParsedPromotion;
  /** The page a scan read it from, when known. The generator does not use it; the chat links it. */
  readonly link?: string;
}

export interface CompetitorInput {
  readonly id: string;
  readonly label: string;
  readonly presence: Readonly<Partial<Record<Vertical, Presence>>>;
  readonly promotions: readonly CompetitorPromotion[];
}

/** The rules a promotion is checked against: the same inputs the compliance check takes. */
export interface ComplianceContext {
  readonly ruleset: Ruleset;
  /** The licences the operator holds. */
  readonly jurisdictions: readonly string[];
  /** Today, YYYY-MM-DD: the day a generated promotion counts as observed. */
  readonly observedOn: string;
}

/**
 * The operator's business limits for drafts (backlog design 2026-12-01, item 2). Every limit is
 * optional; an absent one is no limit. They change generated values only and never flag anything:
 * they are not compliance rules, and a compliance rule is stronger than a limit.
 */
export interface GenerationLimits {
  /** The lowest wagering multiplier a draft may ask for (x). */
  readonly min_wagering?: number;
  /** The highest wagering multiplier a draft may ask for (x). */
  readonly max_wagering?: number;
  /** The highest bonus amount (maximum bonus, bonus value), in one currency. */
  readonly max_bonus?: { readonly amount: number; readonly currency: string };
  /** The highest deposit match percent. */
  readonly max_match_percent?: number;
  /** The highest number of free spins. */
  readonly max_free_spins?: number;
}

export type LimitKey = keyof GenerationLimits;

/** One comparison line: what "Generate for one line" targets (a /compare row). */
export interface TargetLine {
  readonly vertical: Vertical;
  readonly row: RuleRowId;
  readonly form: Form;
}

export interface GenerationInput {
  /** The operator's active verticals (`multi` is ignored: nothing is generated for it). */
  readonly verticals: readonly Vertical[];
  readonly own: readonly ParsedPromotion[];
  readonly competitors: readonly CompetitorInput[];
  readonly settings: GenerationSettings;
  /** Business limits, applied after the stance value and before the rule repair. */
  readonly limits?: GenerationLimits;
  /**
   * The rule set the generated compliance check uses. When present, each draft is checked with its
   * mechanical rules and repaired where a fixed repair exists (repair.ts); what still breaks a rule
   * is left for the check to flag.
   */
  readonly rules?: ComplianceContext;
  /** One line only: the result is one promotion for this line (`settings.count` is ignored). */
  readonly line?: TargetLine;
}

/** The templates the generator repairs a draft for (mechanical, offline). */
export type RepairedTemplate =
  'MAX_WAGERING' | 'PROHIBITED_PHRASE' | 'REQUIRED_FIELD' | 'CONDITIONAL_FIELD';

/** Where one field of a promotion lives: the promotion itself or one component (0-based). */
export type At = 'promotion' | number;

/** One competitor value a generated value was derived from. */
export interface SourceValue {
  readonly competitor_id: string;
  readonly competitor_label: string;
  readonly promotion_id: string;
  readonly promotion_name: string;
  readonly value: string | number;
}

/**
 * `median`: the conservative stance, the middle competitor value (with an even count, the less
 * generous of the two middle values, so the value is always one a competitor states).
 * `beat_best`: the aggressive stance, the best competitor value improved by `STEP_PERCENT` (stance.ts).
 */
export type ValueRule = 'median' | 'beat_best';

/**
 * Why a draft value is what it is. `level`: the index of the level the value sits in, when the
 * component states its values as levels (a value of level 1 is `at: 0, level: 1`); absent for a
 * value set on the component or the promotion itself.
 */
export type Reason = { readonly level?: number } & (
  | {
      /** A numeric value pitched against competitor values of the same comparison line. */
      readonly kind: 'value';
      readonly at: At;
      readonly field: string;
      readonly value: number;
      readonly stance: Stance;
      readonly rule: ValueRule;
      /** Every competitor value that was considered. */
      readonly sources: readonly SourceValue[];
      /** The competitor values that decided it: the median one, or the best one(s). */
      readonly decisive: readonly SourceValue[];
      /** The value the other stance would have produced from the same sources. */
      readonly alternative: { readonly stance: Stance; readonly value: number };
      readonly text: string;
    }
  | {
      /** A stated choice (currency, wagering basis): the one most competitor values state. */
      readonly kind: 'most_common';
      readonly at: At;
      readonly field: string;
      readonly value: string;
      readonly sources: readonly SourceValue[];
      readonly text: string;
    }
  | {
      /**
       * A logic answer or the vertical. `gap` and `common`: the answers competitor components of
       * that comparison line state (the most common full set of answers); `starter`: a fixed
       * starter answer, used only when there is no competitor promotion to learn from.
       */
      readonly kind: 'logic';
      readonly at: number;
      readonly field: `logic.${LogicQuestion}` | 'vertical';
      readonly value: string;
      readonly rule: 'gap' | 'common' | 'starter';
      readonly sources: readonly SourceValue[];
      readonly text: string;
    }
  | {
      /**
       * A generation limit changed this value (`applied`), or could not be applied to it (an
       * amount limit in another currency than the draft's). `previous` is the reason it replaced.
       */
      readonly kind: 'limit';
      readonly at: At;
      readonly field: string;
      readonly limit: LimitKey;
      readonly applied: boolean;
      /** The value before the limit. */
      readonly before: number;
      /** The value after it (the same as `before` when not applied). */
      readonly value: number;
      readonly previous?: Reason;
      readonly text: string;
    }
  | {
      /**
       * A compliance rule of the rule set changed the draft (`applied`), or asked for a change the
       * generator could not make (`applied: false`: the check still runs and flags or does not
       * assess it). `rule_id` is always a rule of the rule set passed in: a repair never cites a
       * rule that does not exist (CLAUDE.md rule 1).
       *
       * MAX_WAGERING lowers `field` (`before` → `value`); REQUIRED_FIELD and CONDITIONAL_FIELD fill
       * `field` from competitor values (`sources`), or leave it missing; PROHIBITED_PHRASE removes
       * `removed` from the generated name and terms text (`at: 'promotion'`, `field: 'raw_text'`).
       */
      readonly kind: 'rule';
      readonly at: At;
      readonly field: string;
      readonly rule_id: string;
      readonly template: RepairedTemplate;
      readonly applied: boolean;
      /** Absent when the field was not set before. */
      readonly before?: unknown;
      /** Absent when the field is not set after. */
      readonly value?: unknown;
      /** PROHIBITED_PHRASE: the words removed, as the generated text had them. */
      readonly removed?: readonly string[];
      /** REQUIRED_FIELD, CONDITIONAL_FIELD: the competitor values a filled value came from. */
      readonly sources?: readonly SourceValue[];
      readonly previous?: Reason;
      readonly text: string;
    }
  | {
      /** Copied from the promotion a chat draft started from (S10h). */
      readonly kind: 'base';
      readonly at: At;
      readonly field: string;
      readonly value: unknown;
      readonly source: BaseRef;
      readonly text: string;
    }
  | {
      /** The operator changed this field in chat; `previous` is the reason it replaced, if any. */
      readonly kind: 'edited';
      readonly at: At;
      readonly field: string;
      /** Set through Apply in the line's calculator (S10i); absent: typed in the chat. */
      readonly via?: 'calculator';
      /** Absent when the edit removed the field. */
      readonly value?: unknown;
      readonly previous?: Reason;
      readonly text: string;
    }
);

/**
 * The promotion a draft made in the chat started from (S10h): one of the operator's own, a
 * competitor's, or the generator's draft of a gap line. `label` is `'you'`, the competitor's domain,
 * or `'generator'`.
 */
export interface BaseRef {
  readonly party: 'own' | 'competitor' | 'generator';
  readonly promotion_id?: string;
  readonly promotion_name?: string;
  readonly label: string;
}

/**
 * Why this promotion was proposed. `gap`: a line competitors cover and the operator does not;
 * `common`: no gap, so a line most competitors cover; `starter`: no competitor promotion at all;
 * `chat`: the AI chat created it from `base` after a discussed change (S10h).
 */
export interface Origin {
  readonly kind: 'gap' | 'common' | 'starter' | 'chat';
  readonly vertical: Vertical;
  readonly row: RuleRowId;
  readonly form: Form;
  /** How many competitors cover the line (0 for a starter). */
  readonly covered_by: number;
  /** The promotion a chat draft started from; only with `kind: 'chat'`. */
  readonly base?: BaseRef;
}

export interface GeneratedPromotion {
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  readonly origin: Origin;
}

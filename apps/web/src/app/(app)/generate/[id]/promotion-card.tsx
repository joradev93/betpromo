import type { ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
import type { Origin, Reason } from '@betpromo/generation';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { cn } from '@/lib/cn.ts';
import {
  DRAFTED_TERMS,
  DRAFTED_TERMS_NOTE,
  FIELDS_TITLE,
  HOW_IT_WORKS,
  LEVEL,
  NO_USABLE_VALUES_NOTE,
  originLine,
  PART,
  PROMOTION_TERMS,
  RULE_NOTES_SUB,
  RULE_NOTES_TITLE,
  STARTER_NOTE,
  VALUES,
} from '../copy.ts';
import type { FieldLine } from '../values.ts';
import {
  componentLines,
  missingComponentLines,
  missingPromotionLines,
  promotionLines,
  reasonCaption,
  reasonFor,
  ruleNotes,
} from '../values.ts';
import { fieldKey } from './turn.ts';

const sectionLabel = 'text-xs font-medium uppercase tracking-wider text-tertiary';

function Lines({
  lines,
  reasons,
  currency,
  changed,
}: {
  readonly lines: readonly FieldLine[];
  readonly reasons: readonly Reason[];
  readonly currency: string | undefined;
  readonly changed: ReadonlySet<string>;
}) {
  return (
    <dl className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-x-4 text-sm">
      {lines.map((line) => {
        const reason =
          line.missing === true ? undefined : reasonFor(reasons, line.at, line.field, line.level);
        const isChanged = changed.has(fieldKey(line.at, line.field, line.level));
        return (
          <div
            key={line.field}
            data-field={line.field}
            data-at={String(line.at)}
            {...(line.level === undefined ? {} : { 'data-level': String(line.level) })}
            {...(line.missing === true ? { 'data-missing': 'true' } : {})}
            {...(isChanged ? { 'data-changed': 'true' } : {})}
            className={cn(
              'col-span-2 grid grid-cols-subgrid border-l-2 py-1.5 pl-2',
              isChanged ? 'border-l-accent bg-elevated' : 'border-l-transparent',
            )}
          >
            <dt className="text-tertiary">{line.label}</dt>
            <dd className="grid gap-0.5">
              <span
                data-value=""
                className={line.missing === true ? 'text-tertiary' : 'font-medium text-primary'}
              >
                {line.value}
              </span>
              {reason === undefined ? null : (
                <span data-reason="" title={reason.text} className="text-xs text-tertiary">
                  {reasonCaption(reason, currency)}
                </span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/**
 * A draft's values, each with where it came from, what the operator's rules and limits did, and the
 * terms text written from those values: the body of `PromotionCard`, also shown in the /compare
 * draft drawer. Nothing here is free text from the chat.
 */
export function PromotionFields({
  promotion,
  reasons,
  changed = new Set(),
}: {
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  /** `<at>:<field>` of the values the last edit changed. */
  readonly changed?: ReadonlySet<string>;
}) {
  const top = promotionLines(promotion);
  const parts = promotion.components.map((c, i) => ({
    component: c,
    ...componentLines(c, i, promotion.currency),
  }));
  const noValues =
    top.length === 0 && parts.every((p) => p.values.length === 0 && p.levels.length === 0);
  // The starter text says no competitor promotion is on a comparable line: only true for a
  // starter offer (its logic reasons say so), never for a line competitors cover.
  const starter = reasons.some((r) => r.kind === 'logic' && r.rule === 'starter');
  const notes = ruleNotes(reasons);
  const topShown = [...top, ...missingPromotionLines(promotion)];
  return (
    <>
      {noValues ? (
        <p data-testid="no-values" className="rounded-sm bg-canvas p-3 text-small text-secondary">
          {starter ? STARTER_NOTE : NO_USABLE_VALUES_NOTE}
        </p>
      ) : null}
      {topShown.length === 0 ? null : (
        <div className="grid gap-2">
          <h3 className={sectionLabel}>{PROMOTION_TERMS}</h3>
          <Lines
            lines={topShown}
            reasons={reasons}
            currency={promotion.currency}
            changed={changed}
          />
        </div>
      )}
      {parts.map(({ component, logic, values, levels }, i) => (
        <div
          key={`${component.vertical}-${String(i)}`}
          data-component={i}
          className="grid gap-3 rounded-sm border border-subtle p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-semibold text-primary">
              {parts.length === 1
                ? ROW_NAMES[rowOf(component.logic)]
                : `${PART(i)}. ${ROW_NAMES[rowOf(component.logic)]}`}
            </p>
            <VerticalBadge vertical={component.vertical} />
          </div>
          {values.length + missingComponentLines(component, i).length === 0 ? null : (
            <div className="grid gap-1">
              <h3 className={sectionLabel}>{VALUES}</h3>
              <Lines
                lines={[...values, ...missingComponentLines(component, i)]}
                reasons={reasons}
                currency={promotion.currency}
                changed={changed}
              />
            </div>
          )}
          {levels.map((level) => (
            <div key={level.level} data-level={level.level} className="grid gap-1">
              <h3 className={sectionLabel}>{LEVEL(level.level, level.condition)}</h3>
              <Lines
                lines={level.values}
                reasons={reasons}
                currency={promotion.currency}
                changed={changed}
              />
            </div>
          ))}
          <div className="grid gap-1">
            <h3 className={sectionLabel}>{HOW_IT_WORKS}</h3>
            <Lines
              lines={logic}
              reasons={reasons}
              currency={promotion.currency}
              changed={changed}
            />
          </div>
        </div>
      ))}
      {notes.length === 0 ? null : (
        <div data-testid="rule-notes" className="grid gap-2">
          <div className="grid gap-0.5">
            <h3 className={sectionLabel}>{RULE_NOTES_TITLE}</h3>
            <p className="text-xs text-tertiary">{RULE_NOTES_SUB}</p>
          </div>
          <ul className="grid gap-1 rounded-sm bg-canvas p-3 text-sm text-secondary">
            {notes.map((note, i) => (
              <li key={`${String(i)}-${note}`}>{note}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid gap-2">
        <h3 className={sectionLabel}>{DRAFTED_TERMS}</h3>
        <p
          data-testid="drafted-terms"
          className="whitespace-pre-wrap rounded-sm bg-canvas p-4 text-sm leading-relaxed text-secondary"
        >
          {promotion.raw_text}
        </p>
        <p className="text-xs text-tertiary">{DRAFTED_TERMS_NOTE}</p>
      </div>
    </>
  );
}

/**
 * The structured promotion (decision 32): every value in plain labels, each with where it came
 * from, then the terms text written from those values. Nothing here is free text from the chat.
 */
export function PromotionCard({
  promotion,
  reasons,
  origin,
  changed = new Set(),
}: {
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  readonly origin: Origin;
  /** `<at>:<field>` of the values the last edit changed. */
  readonly changed?: ReadonlySet<string>;
}) {
  return (
    <section
      data-testid="promotion-card"
      aria-labelledby="promotion-title"
      className="grid gap-5 rounded-md bg-surface p-5 shadow-card"
    >
      <div className="grid gap-1">
        <h2 id="promotion-title" className="text-base font-bold">
          {FIELDS_TITLE}
        </h2>
        <p className="text-small text-tertiary">{originLine(origin)}</p>
      </div>
      <PromotionFields promotion={promotion} reasons={reasons} changed={changed} />
    </section>
  );
}

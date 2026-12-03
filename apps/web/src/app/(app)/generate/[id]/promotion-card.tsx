import type { ParsedPromotion } from '@betpromo/domain';
import { ROW_NAMES, rowOf } from '@betpromo/domain';
import type { Origin, Reason } from '@betpromo/generation';
import type { ReactNode } from 'react';
import {
  BOX_CLASS,
  CARD_CLASS,
  GAMES,
  PromotionHeader,
  ROWS_CLASS,
  ROWS_GRID,
  WHOLE_OFFER,
  WHY_ON_LINE,
  componentsTitle,
  levelTitle,
} from '@/components/promotion/promotion-layout.tsx';
import { LOGIC_INFO } from '@/components/promotion/logic-info.ts';
import { MoneySummary } from '@/components/promotion/money-summary.tsx';
import { InfoTip } from '@/components/ui/info-tip.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { gamesOnLine } from '@/data/line-view.ts';
import { cn } from '@/lib/cn.ts';
import {
  DRAFTED_TERMS,
  DRAFTED_TERMS_NOTE,
  NO_USABLE_VALUES_NOTE,
  NOT_SET,
  originLine,
  RULE_NOTES_SUB,
  RULE_NOTES_TITLE,
  STARTER_NOTE,
} from '../copy.ts';
import type { FieldLine } from '../values.ts';
import { componentLines, promotionLines, reasonCaption, reasonFor, ruleNotes } from '../values.ts';
import { fieldKey } from './turn.ts';

const sectionLabel = 'text-xs font-medium uppercase tracking-wider text-tertiary';

/**
 * Rows of terms in the shared grid, each value with where it came from. `hooks`: the test and
 * highlight attributes; off for a repeat of values shown again below (why it is on this line).
 */
function Lines({
  lines,
  reasons,
  currency,
  changed,
  hooks = true,
}: {
  readonly lines: readonly FieldLine[];
  readonly reasons: readonly Reason[];
  readonly currency: string | undefined;
  readonly changed: ReadonlySet<string>;
  readonly hooks?: boolean;
}) {
  if (lines.length === 0) return null;
  return (
    <dl className={ROWS_GRID}>
      {lines.map((line) => {
        const reason =
          line.missing === true ? undefined : reasonFor(reasons, line.at, line.field, line.level);
        const isChanged = hooks && changed.has(fieldKey(line.at, line.field, line.level));
        return (
          <div
            key={line.field}
            {...(hooks
              ? {
                  'data-field': line.field,
                  'data-at': String(line.at),
                  ...(line.level === undefined ? {} : { 'data-level': String(line.level) }),
                  ...(line.missing === true ? { 'data-missing': 'true' } : {}),
                }
              : {})}
            {...(isChanged ? { 'data-changed': 'true' } : {})}
            // The changed mark sits just outside the row, so the text lines up with every other
            // promotion view's rows (owner request, 2026-12-03).
            className={cn(
              'relative col-span-2 grid grid-cols-subgrid py-1',
              isChanged &&
                'bg-elevated before:absolute before:inset-y-0 before:-left-2 before:w-0.5 before:bg-accent',
            )}
          >
            <dt className="flex items-center gap-1 text-tertiary">
              {line.label}
              {LOGIC_INFO[line.field] === undefined ? null : (
                <InfoTip label={line.label} text={LOGIC_INFO[line.field]} />
              )}
            </dt>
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

/** The games a draft names on its line, with where they came from, or "Not set". */
function GamesLine({
  promotion,
  reasons,
  currency,
}: {
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  readonly currency: string | undefined;
}) {
  const games = gamesOnLine(
    promotion,
    promotion.components.map((_, i) => i),
  );
  const at = promotion.components.findIndex(
    (c) => (c as unknown as Readonly<Record<string, unknown>>)['eligible_games'] !== undefined,
  );
  const reason = at === -1 ? undefined : reasonFor(reasons, at, 'eligible_games');
  return (
    <dl className={`${ROWS_CLASS} mt-2 border-t border-subtle pt-2`} data-games="">
      <dt className="text-tertiary">{GAMES}</dt>
      <dd className="grid gap-0.5">
        <span className={games.length === 0 ? 'text-tertiary' : 'text-primary'}>
          {games.length === 0 ? NOT_SET : games.join(', ')}
        </span>
        {reason === undefined ? null : (
          <span title={reason.text} className="text-xs text-tertiary">
            {reasonCaption(reason, currency)}
          </span>
        )}
      </dd>
    </dl>
  );
}

/**
 * A draft in the layout every promotion view on the line page shares (owner request, 2026-12-03):
 * why it is on this line, the whole offer, each component with its values in the shared order, then
 * the drafted terms where a promotion shows its source text. Each value also says where it came
 * from; what the operator's rules and limits did comes last. Nothing here is free text from the
 * chat. Also the body of the /compare draft drawer.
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
  const currency = promotion.currency;
  const top = promotionLines(promotion);
  const parts = promotion.components.map((c, i) => ({
    component: c,
    ...componentLines(c, i, currency),
  }));
  const stated = (lines: readonly FieldLine[]) => lines.some((l) => l.missing !== true);
  const noValues = !stated(top) && parts.every((p) => !stated(p.values) && p.levels.length === 0);
  // The starter text says no competitor promotion is on a comparable line: only true for a
  // starter offer (its logic reasons say so), never for a line competitors cover.
  const starter = reasons.some((r) => r.kind === 'logic' && r.rule === 'starter');
  const notes = ruleNotes(reasons);
  const lines = (list: readonly FieldLine[], hooks = true) => (
    <Lines lines={list} reasons={reasons} currency={currency} changed={changed} hooks={hooks} />
  );
  return (
    <div className="grid gap-8">
      {noValues ? (
        <p data-testid="no-values" className="rounded-sm bg-canvas p-3 text-small text-secondary">
          {starter ? STARTER_NOTE : NO_USABLE_VALUES_NOTE}
        </p>
      ) : null}
      <section className="grid gap-3" data-line-reason="">
        <h3 className={sectionLabel}>{WHY_ON_LINE}</h3>
        <div className="rounded-sm border border-subtle p-4">
          {parts.map(({ component, logic }, i) => (
            <div key={`${component.vertical}-${String(i)}`}>{lines(logic, false)}</div>
          ))}
          <GamesLine promotion={promotion} reasons={reasons} currency={currency} />
        </div>
      </section>
      <section className="grid gap-3">
        <h3 className={sectionLabel}>{WHOLE_OFFER}</h3>
        <div className="rounded-sm border border-subtle p-4">{lines(top)}</div>
      </section>
      <section className="grid gap-3">
        <h3 className={sectionLabel}>{componentsTitle(parts.length)}</h3>
        {parts.map(({ component, logic, values, levels }, i) => (
          <div key={`${component.vertical}-${String(i)}`} data-component={i} className={BOX_CLASS}>
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-primary">
                {`${String(i + 1)}. ${ROW_NAMES[rowOf(component.logic)]}`}
              </p>
              <VerticalBadge vertical={component.vertical} />
            </div>
            {lines(logic)}
            {lines(values)}
            {levels.map((level) => (
              <div key={level.level} data-level={level.level} className="grid gap-1">
                <h4 className={sectionLabel}>{levelTitle(level.level, level.condition)}</h4>
                {lines(level.values)}
              </div>
            ))}
          </div>
        ))}
      </section>
      <MoneySummary promotion={promotion} />
      <section className="grid gap-3">
        <h3 className={sectionLabel}>{DRAFTED_TERMS}</h3>
        <p
          data-testid="drafted-terms"
          className="whitespace-pre-wrap rounded-sm bg-canvas p-4 text-sm leading-relaxed text-secondary"
        >
          {promotion.raw_text}
        </p>
        <p className="text-xs text-tertiary">{DRAFTED_TERMS_NOTE}</p>
      </section>
      {notes.length === 0 ? null : (
        <section data-testid="rule-notes" className="grid gap-2">
          <div className="grid gap-0.5">
            <h3 className={sectionLabel}>{RULE_NOTES_TITLE}</h3>
            <p className="text-xs text-tertiary">{RULE_NOTES_SUB}</p>
          </div>
          <ul className="grid gap-1 rounded-sm bg-canvas p-3 text-sm text-secondary">
            {notes.map((note, i) => (
              <li key={`${String(i)}-${note}`}>{note}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/**
 * The structured promotion (decision 32) in the card every promotion view shares: its name and
 * products, where it came from, and one action on the right (Export on the line page), then its
 * values. Nothing here is free text from the chat.
 */
export function PromotionCard({
  promotion,
  reasons,
  origin,
  changed = new Set(),
  action,
}: {
  readonly promotion: ParsedPromotion;
  readonly reasons: readonly Reason[];
  readonly origin: Origin;
  /** `<at>:<field>` of the values the last edit changed. */
  readonly changed?: ReadonlySet<string>;
  /** On the right of the header, where a promotion shows "Open on <site>". */
  readonly action?: ReactNode;
}) {
  return (
    <section data-testid="promotion-card" aria-labelledby="promotion-title" className={CARD_CLASS}>
      <PromotionHeader
        id="promotion-title"
        name={promotion.name}
        verticals={promotion.verticals}
        subtitle={originLine(origin)}
        action={action}
      />
      <PromotionFields promotion={promotion} reasons={reasons} changed={changed} />
    </section>
  );
}

import type { Component, ParsedPromotion } from '@betpromo/domain';
import { LOGIC_QUESTION_NAMES, ROW_NAMES, rowOf } from '@betpromo/domain';
// The pure entry: the package root also loads the email's token file, which Next cannot bundle.
import { fieldLabel, valueText } from '@betpromo/alert/format';
import { gamesOnLine } from '@/data/line-view.ts';
import { sectionLabel } from './promotion-detail.tsx';

/** The games a component names, as it states them; "not stated" when it names none. */
function Games({ promotion, at }: { readonly promotion: ParsedPromotion; readonly at: number }) {
  const games = gamesOnLine(promotion, [at]);
  return (
    <dl
      data-games=""
      className="mt-2 grid grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-x-4 border-t border-subtle pt-2 text-sm"
    >
      <dt className="text-tertiary">Games</dt>
      <dd className={games.length === 0 ? 'text-tertiary' : 'text-primary'}>
        {games.length === 0 ? 'not stated' : games.join(', ')}
      </dd>
    </dl>
  );
}

/**
 * Shown at the top of a line whose parties name different games (owner decision, 2026-12-02): a
 * line groups offers by how they work, not by game, so their values may not compare like for like.
 */
export function GamesWarning({
  warning,
}: {
  readonly warning: readonly { readonly label: string; readonly games: readonly string[] }[];
}) {
  return (
    <div
      data-testid="games-differ"
      className="grid w-fit gap-1 rounded-md bg-surface px-3 py-2 text-small shadow-card"
    >
      <p className="font-medium text-warning">
        The promotions on this line are for different games. Compare their values with care.
      </p>
      <ul className="grid gap-0.5 text-secondary">
        {warning.map((w) => (
          <li key={w.label}>{`${w.label}: ${w.games.join(', ')}`}</li>
        ))}
      </ul>
    </div>
  );
}

/** Each stated logic answer of a component with the exact phrase that states it. */
function Answers({ component }: { readonly component: Component }) {
  return (
    <dl className="grid grid-cols-[minmax(0,180px)_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
      {LOGIC_QUESTION_NAMES.flatMap((q) => {
        const answer = component.logic[q];
        if (answer === undefined) return [];
        return [
          <div key={q} className="contents">
            <dt className="text-tertiary">{fieldLabel(`logic.${q}`)}</dt>
            <dd className="text-primary">
              {valueText(`logic.${q}`, answer.value)}{' '}
              <span className="text-secondary">{`«${answer.evidence}»`}</span>
            </dd>
          </div>,
        ];
      })}
    </dl>
  );
}

/**
 * Why a promotion sits on a comparison line (S10h spec §2 goal 4): for each component on the line,
 * its logic answers with the evidence quotes — what `rowOf` and the reward form placed it by.
 * Components on other lines stay folded, named by their own line.
 */
export function LineReason({
  promotion,
  onLine,
}: {
  readonly promotion: ParsedPromotion;
  readonly onLine: readonly number[];
}) {
  return (
    <section className="grid gap-3" data-line-reason="">
      <h3 className={sectionLabel}>Why it is on this line</h3>
      {promotion.components.map((component, i) =>
        onLine.includes(i) ? (
          <div
            key={`${component.vertical}-${String(i)}`}
            className="rounded-sm border border-subtle p-4"
          >
            <Answers component={component} />
            <Games promotion={promotion} at={i} />
          </div>
        ) : (
          <details
            key={`${component.vertical}-${String(i)}`}
            className="rounded-sm border border-subtle px-4 py-3 text-sm"
          >
            <summary className="cursor-pointer text-secondary">
              {`On another line: ${ROW_NAMES[rowOf(component.logic)]} · ${(component.logic.reward_form?.value ?? 'not stated').replace('_', ' ')}`}
            </summary>
            <div className="pt-3">
              <Answers component={component} />
            </div>
          </details>
        ),
      )}
    </section>
  );
}

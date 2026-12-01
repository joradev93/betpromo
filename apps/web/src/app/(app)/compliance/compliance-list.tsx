import type { Coverage, Flag } from '@betpromo/compliance';
import { NotAssessedRow } from '@/components/honesty/not-assessed-row.tsx';
import type { OwnCompliance } from '@/data/compliance.ts';
import { FlagCard, jurisdictionText } from './flag-card.tsx';

const COVERAGE_REASON: Readonly<Record<NonNullable<Coverage['reason']>, string>> = {
  rules_pending_review: 'rules pending review',
  no_ruleset: 'rules not yet covered',
};

function coverageReason(c: Coverage): string {
  if (c.reason !== undefined) return COVERAGE_REASON[c.reason];
  return 'rules not yet covered';
}

function PromotionBlock({
  item,
  held,
}: {
  readonly item: OwnCompliance;
  readonly held: ReadonlySet<string>;
}) {
  const name = item.promotion.promotion.name;
  const report = item.report;
  return (
    <section className="grid gap-3" data-testid="compliance-promotion">
      <h2 className="text-base font-bold">{name}</h2>
      {item.state === 'not_checked' || report === undefined ? (
        <div className="rounded-md bg-surface shadow-card">
          <NotAssessedRow subject={name} reason="Not checked yet" />
        </div>
      ) : (
        <>
          {report.results
            .filter((r): r is Flag => r.outcome === 'breach')
            .map((flag) => (
              <FlagCard key={flag.rule_id} flag={flag} />
            ))}
          <div className="rounded-md bg-surface shadow-card empty:hidden">
            {report.results.flatMap((r) =>
              r.outcome === 'not_assessed'
                ? [
                    <NotAssessedRow
                      key={r.rule_id}
                      subject={`${r.rule_id} · ${jurisdictionText(r.jurisdiction)}`}
                      reason={r.detail}
                    />,
                  ]
                : [],
            )}
            {report.coverage
              .filter((c) => held.has(c.jurisdiction) && c.status !== 'covered')
              .map((c) => (
                <NotAssessedRow
                  key={c.jurisdiction}
                  subject={c.jurisdiction}
                  reason={
                    c.status === 'partial'
                      ? `only partly covered, ${coverageReason(c)}`
                      : coverageReason(c)
                  }
                />
              ))}
          </div>
        </>
      )}
    </section>
  );
}

/**
 * The operator's own promotions with their compliance results (spec stage 12). Never given a
 * competitor's promotion. Everything not checked is a `NotAssessedRow`, never a tick, never left out.
 */
export function ComplianceList({
  items,
  jurisdictions,
  flags,
}: {
  readonly items: readonly OwnCompliance[];
  readonly jurisdictions: readonly string[];
  readonly flags: number;
}) {
  const held = new Set(jurisdictions);
  return (
    <div className="grid gap-6">
      <h2 className="text-sm font-bold">{`Compliance flags · ${String(flags)} need review`}</h2>
      {jurisdictions.length === 0 ? (
        <div className="rounded-md bg-surface shadow-card">
          <NotAssessedRow subject="Licence jurisdictions" reason="No licence jurisdictions set" />
        </div>
      ) : null}
      {items.length === 0 ? (
        <p className="text-small text-secondary">No promotions of yours to check yet.</p>
      ) : (
        items.map((item) => <PromotionBlock key={item.promotion.id} item={item} held={held} />)
      )}
    </div>
  );
}

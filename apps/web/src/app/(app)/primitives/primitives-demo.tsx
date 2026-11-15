'use client';

import { type ReactNode, useState } from 'react';
import { AbsentVertical } from '@/components/honesty/absent-vertical.tsx';
import { DestructiveConfirm } from '@/components/honesty/destructive-confirm.tsx';
import { HistoricValue } from '@/components/honesty/historic-value.tsx';
import { NotAssessedRow } from '@/components/honesty/not-assessed-row.tsx';
import { ProvisionalMatch } from '@/components/honesty/provisional-match.tsx';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import { STATUS, VERTICAL_ORDER } from '@/design/semantics.ts';

function Section({
  id,
  title,
  note,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly children: ReactNode;
}) {
  return (
    <section data-testid={id} className="grid gap-4 rounded-md border border-subtle bg-surface p-5">
      <div className="grid gap-0.5">
        <h2 className="text-base font-semibold">{title}</h2>
        <p className="text-small text-tertiary">{note}</p>
      </div>
      {children}
    </section>
  );
}

function Labelled({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium uppercase tracking-wider text-tertiary">{label}</span>
      <div>{children}</div>
    </div>
  );
}

const exportOption =
  'inline-flex h-8 items-center rounded-sm border border-default bg-surface px-3 text-sm font-medium text-primary';

export function PrimitivesDemo() {
  const [decisionA, setDecisionA] = useState<'confirmed' | 'rejected' | undefined>(undefined);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removed, setRemoved] = useState(false);

  return (
    <div className="grid gap-6">
      <Section
        id="historic-value"
        title="HistoricValue"
        note="Decision 37: a value that depends on history. No history is a dash with its reason, never a zero."
      >
        <div className="grid grid-cols-3 gap-6">
          <Labelled label="Changes 7d · no history">
            <span data-testid="historic-none">
              <HistoricValue value={{ kind: 'none', reason: 'first scan' }} />
            </span>
          </Labelled>
          <Labelled label="Changes 7d · history, nothing changed">
            <span data-testid="historic-zero">
              <HistoricValue value={{ kind: 'value', value: 0 }} />
            </span>
          </Labelled>
          <Labelled label="Changes 7d · history">
            <HistoricValue value={{ kind: 'value', value: 12 }} />
          </Labelled>
        </div>
      </Section>

      <Section
        id="not-assessed"
        title="NotAssessedRow"
        note="Decision 30: an area that was not checked is shown, neutral, never as passed."
      >
        <div className="rounded-md border border-subtle">
          <NotAssessedRow subject="Curaçao" reason="rules not yet covered" />
        </div>
      </Section>

      <Section
        id="absent-vertical"
        title="AbsentVertical"
        note="Decision 19: a competitor absent from a vertical gets a label, never an empty circle."
      >
        <div className="flex gap-6">
          {VERTICAL_ORDER.filter((v) => v !== 'multi').map((v) => (
            <AbsentVertical key={v} vertical={v} />
          ))}
        </div>
      </Section>

      <Section
        id="provisional"
        title="ProvisionalMatch"
        note="Decision 40: an ambiguous match is shown at once and answered inline."
      >
        <div className="grid gap-3">
          <div data-testid="provisional-live">
            <ProvisionalMatch
              decision={decisionA}
              onConfirm={() => setDecisionA('confirmed')}
              onReject={() => setDecisionA('rejected')}
            >
              leovegas.com · Welcome package changed
            </ProvisionalMatch>
          </div>
          <ProvisionalMatch
            decision="confirmed"
            onConfirm={() => undefined}
            onReject={() => undefined}
          >
            casumo.com · Cashback changed
          </ProvisionalMatch>
          <ProvisionalMatch
            decision="rejected"
            onConfirm={() => undefined}
            onReject={() => undefined}
          >
            bet365.com · Acca boost changed
          </ProvisionalMatch>
        </div>
      </Section>

      <Section
        id="destructive-confirm"
        title="DestructiveConfirm"
        note="Decision 25: removing something names exactly what is destroyed."
      >
        <div>
          <Button variant="destructive" onClick={() => setRemoveOpen(true)}>
            Remove casumo.com
          </Button>
          <DestructiveConfirm
            open={removeOpen}
            onOpenChange={setRemoveOpen}
            title="Remove casumo.com?"
            description="This permanently deletes everything collected for this competitor."
            counts={[
              { label: 'Promotions tracked', value: '11' },
              { label: 'Changes recorded', value: '23' },
              { label: 'History since', value: '14 Jun' },
            ]}
            confirmLabel="Remove"
            onConfirm={() => {
              setRemoved(true);
              setRemoveOpen(false);
            }}
          />
          <span data-testid="remove-result" className="ml-3 text-small text-tertiary">
            {removed ? 'Removed (demo only, nothing is deleted)' : ''}
          </span>
        </div>
      </Section>

      <Section
        id="soon"
        title="SoonBadge"
        note="Decision 33: unavailable options stay visible, in position, with no date."
      >
        <div className="flex flex-wrap gap-3">
          <button type="button" className={exportOption}>
            Copy config
          </button>
          <button type="button" className={exportOption}>
            Download JSON · CSV
          </button>
          <span data-testid="soon-jira">
            <SoonBadge>
              <button type="button" className={exportOption}>
                Open Jira ticket
              </button>
            </SoonBadge>
          </span>
          <SoonBadge>
            <button type="button" className={exportOption}>
              Send webhook
            </button>
          </SoonBadge>
        </div>
      </Section>

      <Section
        id="typography"
        title="Typography"
        note="Inter for the interface, Geist Mono for data. Letters outside basic Latin load their own Inter file."
      >
        <div className="grid gap-2">
          <p className="text-xl font-semibold tracking-tight">Screen title 20/28</p>
          <p className="text-base font-semibold">Section head 16/24</p>
          <p className="text-sm">Body 14/20 · Łódź, Kraków, Győr · Ελλάδα · Москва</p>
          <p className="font-mono text-small text-secondary">UKGC · casumo.com · 35x</p>
        </div>
      </Section>

      <Section
        id="buttons"
        title="Button"
        note="Design brief §7. The spinner appears only while submitting."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button size="sm">Small</Button>
          <Button size="xs">Extra small</Button>
          <Button submitting>Saving</Button>
        </div>
      </Section>

      <Section
        id="badges"
        title="Badge, StatusDot, VerticalBadge"
        note="Status colours and vertical colours never stand in for each other."
      >
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-2">
            <Badge>neutral</Badge>
            <Badge variant="accent">accent</Badge>
            {STATUS.map((s) => (
              <Badge key={s} variant={s}>
                {s}
              </Badge>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {STATUS.map((s) => (
              <span key={s} className="inline-flex items-center gap-1.5 text-small text-secondary">
                <StatusDot status={s} label={s} />
                {s}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5 text-small text-secondary">
              <StatusDot status="neutral" label="neutral" />
              neutral
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {VERTICAL_ORDER.map((v) => (
              <VerticalBadge key={v} vertical={v} />
            ))}
          </div>
        </div>
      </Section>

      <Section
        id="skeletons"
        title="Skeleton"
        note="Page loads show skeletons in the shape of the content, never a spinner."
      >
        <div className="grid gap-2">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-2/3" />
        </div>
      </Section>
    </div>
  );
}

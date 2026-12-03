'use client';

import { RTP_RANGES, categoryOf, knobsOf, withChanges } from '@betpromo/economics';
import { Calculator, Download } from 'lucide-react';
import { useMemo, useState, useTransition } from 'react';
import { CAPPED_NOTE, MODEL_LIMITS } from '@/components/promotion/money-text.ts';
import { BOX_CLASS } from '@/components/promotion/promotion-layout.tsx';
import { Button } from '@/components/ui/button.tsx';
import { InfoTip } from '@/components/ui/info-tip.tsx';
import {
  Sheet,
  SheetBody,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet.tsx';
import { INPUT_CLASS } from '@/app/(onboarding)/onboarding/fields.tsx';
import {
  Field,
  LABEL,
  knobGroups,
  knobLabel,
  panelNeeds,
  parsed,
  readInputs,
  readRtp,
  share,
  startText,
} from './calculator-inputs.tsx';
import type { LineKey } from '@/data/line-view.ts';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { applyCalculatorAction } from './actions.ts';
import { applyPlan } from './calculator-apply.ts';
import { calculatorCsv, downloadCsv } from './calculator-csv.ts';
import { TermTable } from './compare-drawer.tsx';
import type { CompareColumn } from './compare-table.ts';
import { orderColumns } from './compare-table.ts';
import {
  CALCULATOR,
  CALCULATOR_DRAFT,
  CALCULATOR_NO_DRAFT,
  CALCULATOR_SAME,
  CALCULATOR_SUB,
  WHAT_IF_BLOCKED,
  APPLY,
  APPLY_CANCEL,
  APPLY_CONFIRM,
  APPLY_DESCRIPTION,
  APPLY_TITLE,
  CALCULATOR_CSV,
  CALCULATOR_CSV_EVERYONE,
  CALCULATOR_CSV_NOT_SET,
  WHAT_IF_DEPOSIT,
  WHAT_IF_DEPOSIT_INFO,
  WHAT_IF_EMPTY,
  WHAT_IF_INVALID,
  WHAT_IF_PLAYERS,
  WHAT_IF_PLAYERS_INFO,
  WHAT_IF_RESET,
  WHAT_IF_RTP,
  WHAT_IF_RTP_FROM,
  WHAT_IF_RTP_INFO,
  WHAT_IF_RTP_INVALID,
  WHAT_IF_RTP_TO,
  WHAT_IF_TAKE_UP,
  WHAT_IF_TAKE_UP_INFO,
  WHAT_IF_TAKE_UP_WAIT,
} from './copy.ts';
import { moneyTable } from './money-table.ts';

const sectionLabel = 'text-xs font-medium uppercase tracking-wider text-tertiary';

/** An RTP end in percent as the field shows it: 0.995 → "99.5". */
const percentText = (r: number): string => String(Math.round(r * 1000) / 10);

/** The typical RTP range of the line's games, in percent: the preset the manager can change. */
function typicalRtp(columns: readonly CompareColumn[]): { low: string; high: string } {
  const c = columns[0];
  const at = c?.onLine[0];
  const vertical = at === undefined ? undefined : c?.promotion.components[at]?.vertical;
  const range = RTP_RANGES[vertical === undefined ? 'slots' : categoryOf(vertical)];
  return { low: percentText(range.low), high: percentText(range.high) };
}

/**
 * The calculator (S10i, owner request after user test 6, 2026-12-03): every promotion on the line in
 * one table, under one set of assumptions, with your draft's terms to try on the left. Tried values
 * live only here; the draft changes only through the chat (decision 32).
 */
/** What Apply needs: the line, the stored draft, and what to do once it is applied. */
export interface ApplyTarget {
  readonly lineKey: LineKey;
  readonly draftId: string;
  readonly onApplied: () => Promise<void>;
}

export function CalculatorView({
  columns,
  apply,
}: {
  readonly columns: readonly CompareColumn[];
  readonly apply?: ApplyTarget;
}) {
  const ordered = useMemo(() => orderColumns(columns), [columns]);
  const draft = ordered.find((c) => c.kind === 'draft');
  const knobs = useMemo(() => (draft === undefined ? [] : knobsOf(draft.promotion)), [draft]);
  const groups = useMemo(
    () => (draft === undefined ? [] : knobGroups(knobs, draft.promotion)),
    [knobs, draft],
  );
  const needs = useMemo(() => {
    const each = ordered.map((c) => panelNeeds(c.promotion));
    return {
      rtp: each.some((n) => n.rtp),
      players: each.some((n) => n.players),
      deposit: each.some((n) => n.deposit),
    };
  }, [ordered]);

  const [texts, setTexts] = useState<Record<string, string>>(() => startText(knobs));
  const typical = useMemo(() => typicalRtp(ordered), [ordered]);
  const [rtpLow, setRtpLow] = useState(typical.low);
  const [rtpHigh, setRtpHigh] = useState(typical.high);
  const [players, setPlayers] = useState('');
  const [takeUp, setTakeUp] = useState('');
  const [deposit, setDeposit] = useState('');

  const { changes, problems } = readInputs(knobs, texts);
  const rtp = readRtp(rtpLow, rtpHigh);
  const blocked = Object.keys(problems).length > 0 || (needs.rtp && rtp === 'invalid');
  const tried = ordered.map((c) =>
    c.kind === 'draft' ? { ...c, promotion: withChanges(c.promotion, changes) } : c,
  );
  const average = parsed(deposit);
  const count = parsed(players);
  const taken = share(takeUp);
  const table = moneyTable(tried, {
    context: {
      ...(rtp === 'invalid' ? {} : { rtp }),
      ...(needs.deposit && typeof average === 'number' && average > 0 ? { deposit: average } : {}),
    },
    ...(needs.players && typeof count === 'number' && taken !== 'invalid'
      ? {
          players: count,
          ...(typeof taken === 'number' ? { takeUp: taken / 100 } : {}),
        }
      : {}),
  });

  const plan = draft === undefined ? undefined : applyPlan(draft.promotion, changes, groups);
  const [confirming, setConfirming] = useState(false);
  const [applyError, setApplyError] = useState<string | undefined>(undefined);
  const [applying, startApply] = useTransition();
  const confirmApply = () => {
    if (apply === undefined || plan === undefined) return;
    startApply(async () => {
      setApplyError(undefined);
      const result = await applyCalculatorAction({
        ...apply.lineKey,
        draftId: apply.draftId,
        message: plan.message,
        changes: plan.changes,
      });
      if (!result.ok) {
        setApplyError(result.message);
        return;
      }
      setConfirming(false);
      await apply.onApplied();
    });
  };

  const exportCsv = () => {
    const start = startText(knobs);
    const csv = calculatorCsv({
      columns: tried.map((c) => ({ party: c.party, name: c.promotion.name })),
      assumptions: [
        ...(needs.rtp ? [[WHAT_IF_RTP, `${rtpLow}% – ${rtpHigh}%`] as const] : []),
        ...(needs.deposit
          ? [[WHAT_IF_DEPOSIT, deposit.trim() === '' ? CALCULATOR_CSV_NOT_SET : deposit] as const]
          : []),
        ...(needs.players
          ? [
              [WHAT_IF_PLAYERS, players.trim() === '' ? CALCULATOR_CSV_NOT_SET : players] as const,
              [
                WHAT_IF_TAKE_UP,
                takeUp.trim() === '' ? CALCULATOR_CSV_EVERYONE : `${takeUp}%`,
              ] as const,
            ]
          : []),
      ],
      tried: groups.flatMap((g) =>
        g.knobs.map(
          (k) =>
            [
              g.title === undefined ? knobLabel(k) : `${g.title} · ${knobLabel(k)}`,
              start[k.key] ?? '',
              texts[k.key] ?? '',
            ] as const,
        ),
      ),
      rows: table.rows,
      notes: [...(table.capped ? [CAPPED_NOTE] : []), ...(table.modelled ? [MODEL_LIMITS] : [])],
    });
    downloadCsv(csv, `calculator-${new Date().toISOString().slice(0, 10)}.csv`);
  };

  // Reset puts the draft's terms and the RTP back; the player count is the manager's own and stays.
  const reset = () => {
    setTexts(startText(knobs));
    setRtpLow(typical.low);
    setRtpHigh(typical.high);
  };

  return (
    <div data-testid="calculator" className="flex min-h-0 flex-1 flex-col gap-4">
      <section aria-label={CALCULATOR_SAME} className={BOX_CLASS}>
        <div className="flex items-center justify-between gap-3">
          <h3 className={sectionLabel}>{CALCULATOR_SAME}</h3>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            data-testid="calculator-csv"
            disabled={blocked}
            onClick={exportCsv}
          >
            <Download aria-hidden="true" />
            {CALCULATOR_CSV}
          </Button>
        </div>
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2">
          {needs.rtp ? (
            <>
              <span className="inline-flex items-center gap-1">
                <span className={LABEL}>{WHAT_IF_RTP}</span>
                <InfoTip label={WHAT_IF_RTP} text={WHAT_IF_RTP_INFO} />
              </span>
              <div className="grid gap-1">
                <span className="inline-flex items-center gap-2 text-sm text-tertiary">
                  <input
                    type="number"
                    data-testid="calculator-rtp-low"
                    min={1}
                    max={99.9}
                    step="any"
                    inputMode="decimal"
                    value={rtpLow}
                    aria-label={WHAT_IF_RTP_FROM}
                    aria-invalid={rtp === 'invalid'}
                    onChange={(e) => setRtpLow(e.target.value)}
                    className={`${INPUT_CLASS} w-20`}
                  />
                  %<span>–</span>
                  <input
                    type="number"
                    data-testid="calculator-rtp-high"
                    min={1}
                    max={99.9}
                    step="any"
                    inputMode="decimal"
                    value={rtpHigh}
                    aria-label={WHAT_IF_RTP_TO}
                    aria-invalid={rtp === 'invalid'}
                    onChange={(e) => setRtpHigh(e.target.value)}
                    className={`${INPUT_CLASS} w-20`}
                  />
                  %
                </span>
                {rtp === 'invalid' ? (
                  <p className="text-xs text-danger">{WHAT_IF_RTP_INVALID}</p>
                ) : null}
              </div>
            </>
          ) : null}
          {needs.deposit ? (
            <Field
              id="calculator-deposit"
              label={WHAT_IF_DEPOSIT}
              info={<InfoTip label={WHAT_IF_DEPOSIT} text={WHAT_IF_DEPOSIT_INFO} />}
              value={deposit}
              invalid={average === 'invalid'}
              onChange={setDeposit}
            />
          ) : null}
          {needs.players ? (
            <>
              <Field
                id="calculator-players"
                label={WHAT_IF_PLAYERS}
                info={<InfoTip label={WHAT_IF_PLAYERS} text={WHAT_IF_PLAYERS_INFO} />}
                value={players}
                invalid={count === 'invalid'}
                onChange={setPlayers}
                step="1"
              />
              <Field
                id="calculator-take-up"
                label={WHAT_IF_TAKE_UP}
                info={<InfoTip label={WHAT_IF_TAKE_UP} text={WHAT_IF_TAKE_UP_INFO} />}
                disabled={typeof count !== 'number' || count === 0}
                placeholder={WHAT_IF_TAKE_UP_WAIT}
                value={takeUp}
                invalid={taken === 'invalid'}
                onChange={setTakeUp}
              />
            </>
          ) : null}
        </div>
      </section>

      <div className="grid min-h-0 flex-1 grid-cols-[300px_minmax(0,1fr)] gap-6">
        <section
          aria-label={CALCULATOR_DRAFT}
          className={`${BOX_CLASS} min-h-0 content-start overflow-auto`}
        >
          <div className="grid gap-2">
            <h3 className={sectionLabel}>{CALCULATOR_DRAFT}</h3>
            {knobs.length === 0 ? null : (
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={reset}>
                  {WHAT_IF_RESET}
                </Button>
                {apply === undefined ? null : (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="calculator-apply"
                    disabled={blocked || plan === undefined || plan.lines.length === 0}
                    onClick={() => {
                      setApplyError(undefined);
                      setConfirming(true);
                    }}
                  >
                    {APPLY}
                  </Button>
                )}
              </div>
            )}
          </div>
          {draft === undefined ? (
            <p className="text-sm text-secondary">{CALCULATOR_NO_DRAFT}</p>
          ) : (
            <div className="grid gap-3">
              {groups.map((g) => (
                <div
                  key={g.key}
                  data-knob-group={g.key}
                  className="grid gap-2 rounded-sm border border-subtle p-3"
                >
                  {g.title === undefined ? null : (
                    <h4 className="text-sm font-semibold text-primary">{g.title}</h4>
                  )}
                  {g.knobs.map((k) => {
                    const id = `calculator-${k.key}`;
                    const problem = problems[k.key];
                    return (
                      <div key={k.key} className="grid gap-1">
                        <label htmlFor={id} className={LABEL}>
                          {knobLabel(k)}
                        </label>
                        <input
                          id={id}
                          data-knob={k.key}
                          type="number"
                          min={0}
                          step="any"
                          inputMode="decimal"
                          value={texts[k.key] ?? ''}
                          aria-invalid={problem !== undefined}
                          onChange={(e) => {
                            const value = e.target.value;
                            setTexts((t) => ({ ...t, [k.key]: value }));
                          }}
                          className={`${INPUT_CLASS} w-full`}
                        />
                        {problem === undefined ? null : (
                          <p className="text-xs text-danger">
                            {problem === 'empty' ? WHAT_IF_EMPTY : WHAT_IF_INVALID}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="flex min-h-0 min-w-0 flex-col gap-3">
          {blocked ? (
            <p data-testid="calculator-blocked" className="text-sm text-secondary">
              {WHAT_IF_BLOCKED}
            </p>
          ) : (
            <>
              <TermTable ordered={tried} rows={table.rows} testId="calculator-table" />
              {table.capped ? (
                <p data-testid="calculator-capped" className="text-sm text-secondary">
                  {CAPPED_NOTE}
                </p>
              ) : null}
              {table.modelled ? <p className="text-xs text-tertiary">{MODEL_LIMITS}</p> : null}
            </>
          )}
        </section>
      </div>
      <Dialog open={confirming} onOpenChange={(o) => (applying ? undefined : setConfirming(o))}>
        <DialogContent width="content" data-testid="calculator-apply-confirm">
          <DialogTitle>{APPLY_TITLE}</DialogTitle>
          <DialogDescription>{APPLY_DESCRIPTION}</DialogDescription>
          <ul className="grid gap-1 rounded-sm bg-canvas p-3 text-sm">
            {(plan?.lines ?? []).map((l) => (
              <li key={l.label} className="flex flex-wrap gap-x-2">
                <span className="text-secondary">{l.label}</span>
                <span className="text-primary">{`${l.from} → ${l.to}`}</span>
              </li>
            ))}
          </ul>
          {applyError === undefined ? null : (
            <p role="alert" className="text-sm text-danger">
              {applyError}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={applying}
              onClick={() => setConfirming(false)}
            >
              {APPLY_CANCEL}
            </Button>
            <Button type="button" disabled={applying} onClick={confirmApply}>
              {APPLY_CONFIRM}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** "Calculator" beside "Compare all", and the wide drawer. Cards open it too ("Open calculator"). */
export function CalculatorDrawer({
  columns,
  open,
  onOpenChange,
  apply,
}: {
  readonly columns: readonly CompareColumn[];
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly apply?: ApplyTarget;
}) {
  const draft = columns.find((c) => c.kind === 'draft');
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        data-testid="calculator-open"
        onClick={() => onOpenChange(true)}
      >
        <Calculator aria-hidden="true" />
        {CALCULATOR}
      </Button>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className="w-[min(1440px,calc(100vw-80px))]"
          // Focus the drawer itself, not its first button: an info tip would open on its own.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
          }}
        >
          <SheetHeader>
            <SheetTitle>{CALCULATOR}</SheetTitle>
            <SheetDescription>{CALCULATOR_SUB}</SheetDescription>
          </SheetHeader>
          <SheetBody className="flex flex-col overflow-hidden pt-0">
            {/* A chat edit gives the draft new terms: the tried values start again from them. */}
            <CalculatorView
              key={JSON.stringify(draft?.promotion.components ?? null)}
              columns={columns}
              {...(apply === undefined ? {} : { apply })}
            />
          </SheetBody>
        </SheetContent>
      </Sheet>
    </>
  );
}

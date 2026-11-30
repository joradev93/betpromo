'use client';

import { PartyPopper } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { StatusDot } from '@/components/ui/status-dot.tsx';
import { CREATED_NEXT, CREATED_TITLE, CREATING_TITLE, GO_TO_SCAN } from './copy.ts';

export type CreatePhase = 'working' | 'done';

/** One confetti piece: where it flies to, how it turns, its colour and its delay. */
interface Piece {
  readonly dx: number;
  readonly dy: number;
  readonly rot: number;
  readonly delay: number;
  readonly colour: string;
}

const COLOURS = ['bg-accent', 'bg-success', 'bg-warning', 'bg-info'];
const PIECE_COUNT = 28;
/** After the server's answer, the pace at which the lines are ticked. */
const TICK_MS = 120;

/** A fixed burst: the same pieces on every render, so the server and the client agree. */
const PIECES: readonly Piece[] = Array.from({ length: PIECE_COUNT }, (_, i) => {
  const angle = (i / PIECE_COUNT) * Math.PI * 2;
  const reach = 110 + ((i * 37) % 70);
  return {
    dx: Math.round(Math.cos(angle) * reach),
    dy: Math.round(Math.sin(angle) * reach * 0.8 - 40),
    rot: ((i * 83) % 360) - 180,
    delay: (i % 5) * 40,
    colour: COLOURS[i % COLOURS.length] ?? 'bg-accent',
  };
});

/**
 * The screen shown while the project is created and right after (spec §5.2 step 5). Every line is
 * work the create action really does, in one transaction. While the request runs, an "in progress"
 * marker moves down the lines at a steady pace so they can be read, but no line is ticked: the
 * transaction saves all of them or none, so every tick waits for the server's answer (a refused
 * create never shows a ticked line). Opaque, not blurred (design brief: no backdrop-blur).
 */
export function CreateProgress({
  phase,
  lines,
  stepMs,
  onContinue,
}: {
  readonly phase: CreatePhase;
  readonly lines: readonly string[];
  readonly stepMs: number;
  readonly onContinue: () => void;
}) {
  // Working: the line marked in progress. Done: how many lines are ticked, one after another.
  const [active, setActive] = useState(0);
  const [ticked, setTicked] = useState(0);

  useEffect(() => {
    if (phase !== 'working') return;
    const timer = setInterval(() => {
      setActive((n) => Math.min(n + 1, lines.length - 1));
    }, stepMs);
    return () => clearInterval(timer);
  }, [phase, lines.length, stepMs]);

  useEffect(() => {
    if (phase !== 'done') return;
    const timer = setInterval(() => {
      setTicked((n) => Math.min(n + 1, lines.length));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [phase, lines.length]);

  // Lines are ticked only in the done phase (the effect above), so no line is ticked while working.
  const doneCount = ticked;
  const percent = Math.round((doneCount / lines.length) * 100);

  return (
    <div
      data-testid="create-progress"
      data-phase={phase}
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas"
    >
      <div className="relative grid w-full max-w-md gap-6 rounded-md bg-surface shadow-card p-8">
        {phase === 'done' ? (
          <div className="relative flex justify-center" aria-hidden="true">
            <div className="pointer-events-none absolute top-1/2 left-1/2 motion-reduce:hidden">
              {PIECES.map((p, i) => (
                <span
                  key={i}
                  className={`bp-confetti absolute block h-2.5 w-1.5 rounded-[2px] ${p.colour}`}
                  style={
                    {
                      '--dx': `${String(p.dx)}px`,
                      '--dy': `${String(p.dy)}px`,
                      '--rot': `${String(p.rot)}deg`,
                      animationDelay: `${String(p.delay)}ms`,
                    } as CSSProperties
                  }
                />
              ))}
            </div>
            <PartyPopper className="bp-pop size-12 text-accent-text" strokeWidth={1.5} />
          </div>
        ) : null}

        <div className="grid gap-1 text-center">
          <h2 className="text-lg font-bold text-primary" role="status">
            {phase === 'done' ? CREATED_TITLE : CREATING_TITLE}
          </h2>
          {phase === 'done' ? <p className="text-sm text-secondary">{CREATED_NEXT}</p> : null}
        </div>

        <div className="h-1 overflow-hidden rounded-[2px] bg-elevated">
          <div
            className="h-full bg-accent transition-[width] duration-300 ease-out"
            style={{ width: `${String(percent)}%` }}
          />
        </div>

        <ul className="grid gap-2">
          {lines.map((line, i) => {
            const done = i < doneCount;
            const running = phase === 'working' && i === active;
            return (
              <li
                key={line}
                data-done={done}
                className={`flex items-center gap-2 text-sm ${done || running ? 'text-primary' : 'text-tertiary'}`}
              >
                <StatusDot
                  status={done ? 'success' : running ? 'warning' : 'neutral'}
                  label={done ? 'Done' : running ? 'In progress' : 'Waiting'}
                />
                {line}
              </li>
            );
          })}
        </ul>

        {phase === 'done' ? (
          <Button type="button" onClick={onContinue}>
            {GO_TO_SCAN}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

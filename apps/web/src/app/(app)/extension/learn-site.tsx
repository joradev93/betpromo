'use client';

import type { Product } from '@betpromo/domain';
import { PRODUCTS } from '@betpromo/domain';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { EXTENSION_ID } from '@/lib/extension-id.ts';
import type { SendMessage } from './detect.ts';
import { reconMessage } from './learn.ts';

const PRODUCT_LABEL: Readonly<Record<Product, string>> = {
  sports_betting: 'Sports betting',
  casino: 'Casino',
  live_casino: 'Live casino',
  poker: 'Poker',
  bingo: 'Bingo',
};

type Run =
  | { readonly state: 'idle' }
  | {
      readonly state: 'running' | 'done' | 'failed';
      readonly log: readonly string[];
      readonly reason?: string;
    };

interface Reply {
  readonly type?: string;
  readonly run_id?: string;
  readonly state?: string;
  readonly log?: readonly string[];
  readonly reason?: string;
}

function send(message: unknown): Promise<Reply | undefined> {
  const runtime = (window as unknown as { chrome?: { runtime?: { sendMessage?: SendMessage } } })
    .chrome?.runtime;
  const sendMessage = runtime?.sendMessage;
  if (sendMessage === undefined) return Promise.resolve(undefined);
  return new Promise((resolve) =>
    sendMessage.call(runtime, EXTENSION_ID, message, (r) => resolve(r as Reply | undefined)),
  );
}

/**
 * "Learn this site" for gate G4 (S07): starts a reconnaissance in the extension and shows its log
 * in plain words as it runs. The capture screens of S10d replace it.
 */
export function LearnSite() {
  const [url, setUrl] = useState('');
  const [products, setProducts] = useState<readonly Product[]>(PRODUCTS);
  const [error, setError] = useState<string | undefined>(undefined);
  const [runId, setRunId] = useState<string | undefined>(undefined);
  const [run, setRun] = useState<Run>({ state: 'idle' });

  useEffect(() => {
    if (runId === undefined) return;
    let stopped = false;
    const poll = async (): Promise<void> => {
      const r = await send({ type: 'recon_status', run_id: runId });
      if (stopped) return;
      if (
        r?.type === 'recon_status' &&
        (r.state === 'running' || r.state === 'done' || r.state === 'failed')
      ) {
        setRun({
          state: r.state,
          log: r.log ?? [],
          ...(r.reason === undefined ? {} : { reason: r.reason }),
        });
        if (r.state !== 'running') return;
      }
      setTimeout(() => void poll(), 1000);
    };
    void poll();
    return () => {
      stopped = true;
    };
  }, [runId]);

  const start = async (): Promise<void> => {
    const request = reconMessage(url, products, window.location.origin);
    if (!request.ok) {
      setError(request.error);
      return;
    }
    setError(undefined);
    const reply = await send(request.message);
    if (reply?.type !== 'recon_started' || reply.run_id === undefined) {
      setError(reply?.reason ?? 'The extension did not answer');
      return;
    }
    setRun({ state: 'running', log: [] });
    setRunId(reply.run_id);
  };

  const toggle = (p: Product): void =>
    setProducts((now) =>
      now.includes(p)
        ? now.filter((x) => x !== p)
        : PRODUCTS.filter((x) => x === p || now.includes(x)),
    );

  return (
    <section className="grid gap-3 rounded-md border border-subtle bg-surface p-4">
      <h2 className="text-sm font-medium text-primary">Learn a competitor site</h2>
      <label className="grid gap-1 text-small text-secondary">
        Promotions page address
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://"
          className="h-8 rounded-sm border border-default bg-base px-2 text-sm text-primary"
        />
      </label>
      <fieldset className="flex flex-wrap gap-3 text-small text-secondary">
        <legend className="mb-1">Products you run</legend>
        {PRODUCTS.map((p) => (
          <label key={p} className="flex items-center gap-1.5">
            <input type="checkbox" checked={products.includes(p)} onChange={() => toggle(p)} />
            {PRODUCT_LABEL[p]}
          </label>
        ))}
      </fieldset>
      {error === undefined ? null : <p className="text-small text-danger">{error}</p>}
      <div>
        <Button type="button" onClick={() => void start()} disabled={run.state === 'running'}>
          Learn this site
        </Button>
      </div>
      {run.state === 'idle' ? null : (
        <div data-testid="recon-run" data-state={run.state} className="grid gap-1 text-small">
          <p className="font-medium text-primary">
            {run.state === 'running'
              ? 'Reading the site'
              : run.state === 'done'
                ? 'Done'
                : `Stopped: ${run.reason ?? ''}`}
          </p>
          <ul className="grid gap-0.5 text-secondary">
            {run.log.map((line, n) => (
              <li key={`${n}-${line}`}>{line}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

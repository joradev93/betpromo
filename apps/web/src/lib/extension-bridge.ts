/**
 * The only path from the web app to the Chrome extension. In production it wraps
 * `chrome.runtime.sendMessage` with the pinned extension id. E2e tests inject a stand-in as
 * `window.__betpromoExtension` (see e2e/support/extension-double.ts).
 */
import type { Product } from '@betpromo/domain';
import type { AppMessage, ExtensionReply, RunState } from '../../../extension/src/messages.ts';
import { EXTENSION_ID } from './extension-id.ts';

export type Bridge = {
  send(message: AppMessage): Promise<ExtensionReply | undefined>;
};

declare global {
  interface Window {
    __betpromoExtension?: Bridge;
  }
}

interface ChromeRuntime {
  readonly lastError?: unknown;
  sendMessage(id: string, message: unknown, reply: (response: unknown) => void): void;
}

const NO_EXTENSION: Bridge = { send: () => Promise.resolve(undefined) };

export function extensionBridge(
  win: Window | undefined = typeof window === 'undefined' ? undefined : window,
): Bridge {
  if (win === undefined) return NO_EXTENSION;
  if (win.__betpromoExtension !== undefined) return win.__betpromoExtension;
  const runtime = (win as unknown as { chrome?: { runtime?: ChromeRuntime } }).chrome?.runtime;
  if (runtime?.sendMessage === undefined) return NO_EXTENSION;
  return {
    send: (message) =>
      new Promise((resolve) => {
        try {
          runtime.sendMessage(EXTENSION_ID, message, (response) => {
            resolve(runtime.lastError === undefined ? (response as ExtensionReply) : undefined);
          });
        } catch {
          resolve(undefined);
        }
      }),
  };
}

export async function ping(bridge: Bridge): Promise<boolean> {
  return (await bridge.send({ type: 'ping' }))?.type === 'pong';
}

export async function startRecon(
  bridge: Bridge,
  url: string,
  products: readonly Product[],
  appOrigin: string,
): Promise<string | { error: string }> {
  const reply = await bridge.send({
    type: 'recon',
    url,
    products: [...products],
    app_origin: appOrigin,
  });
  if (reply?.type === 'recon_started') return reply.run_id;
  if (reply?.type === 'error') return { error: reply.reason };
  return { error: 'The extension did not answer' };
}

export async function reconStatus(bridge: Bridge, runId: string): Promise<RunState | undefined> {
  const reply = await bridge.send({ type: 'recon_status', run_id: runId });
  if (reply?.type !== 'recon_status') return undefined;
  return reply.state === 'failed'
    ? { state: 'failed', log: reply.log, reason: reply.reason }
    : reply.state === 'done'
      ? { state: 'done', log: reply.log, domain: reply.domain }
      : { state: 'running', log: reply.log };
}

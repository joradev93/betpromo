/**
 * Network recording through chrome.debugger (owner decision D2): every XHR, fetch and document
 * request of a tab and of its iframes (flattened target sessions), with post data and the
 * response body. Chrome shows its "debugging this browser" bar while attached; detach() always
 * runs at the end of a reconnaissance.
 */
import type { NetworkEntry } from './recon/observation.ts';

const MAX_BODY = 2_000_000;
const MAX_ENTRIES = 300;
const KEPT_TYPES = new Set(['XHR', 'Fetch', 'Document']);

interface Pending {
  method: 'GET' | 'POST';
  url: string;
  body?: string;
  content_type?: string;
  status?: number;
  mime?: string;
}

type Target = chrome.debugger.DebuggerSession;

export class NetworkRecorder {
  private readonly pending = new Map<string, Pending>();
  private readonly entries: NetworkEntry[] = [];
  private lastActivity = Date.now();
  private readonly listener = (source: Target, method: string, params?: object): void => {
    void this.onEvent(source, method, (params ?? {}) as Record<string, unknown>);
  };

  constructor(private readonly tabId: number) {}

  async start(): Promise<void> {
    await chrome.debugger.attach({ tabId: this.tabId }, '1.3');
    chrome.debugger.onEvent.addListener(this.listener);
    await chrome.debugger.sendCommand({ tabId: this.tabId }, 'Network.enable', {});
    await chrome.debugger.sendCommand({ tabId: this.tabId }, 'Target.setAutoAttach', {
      autoAttach: true,
      waitForDebuggerOnStart: false,
      flatten: true,
    });
  }

  async stop(): Promise<void> {
    chrome.debugger.onEvent.removeListener(this.listener);
    try {
      await chrome.debugger.detach({ tabId: this.tabId });
    } catch {
      /* already detached (tab closed or the user cancelled) */
    }
  }

  /** A position to read entries from later (entries recorded after this call). */
  mark(): number {
    return this.entries.length;
  }

  since(mark: number): NetworkEntry[] {
    return this.entries.slice(mark);
  }

  all(): NetworkEntry[] {
    return [...this.entries];
  }

  /** Resolves when no request was seen for `quietMs`, or after `maxMs`. */
  async settle(quietMs = 1500, maxMs = 15_000): Promise<void> {
    const started = Date.now();
    this.lastActivity = Date.now();
    while (Date.now() - started < maxMs && Date.now() - this.lastActivity < quietMs) {
      await new Promise((r) => setTimeout(r, 250));
    }
  }

  private async onEvent(source: Target, method: string, p: Record<string, unknown>): Promise<void> {
    if (source.tabId !== this.tabId) return;
    const session: Target =
      source.sessionId === undefined
        ? { tabId: this.tabId }
        : { tabId: this.tabId, sessionId: source.sessionId };
    const key = `${source.sessionId ?? ''}:${String(p['requestId'])}`;
    switch (method) {
      case 'Target.attachedToTarget': {
        const sessionId = p['sessionId'] as string;
        await chrome.debugger
          .sendCommand({ tabId: this.tabId, sessionId }, 'Network.enable', {})
          .catch(() => undefined);
        return;
      }
      case 'Network.requestWillBeSent': {
        this.lastActivity = Date.now();
        if (!KEPT_TYPES.has(String(p['type']))) return;
        const req = p['request'] as {
          method: string;
          url: string;
          postData?: string;
          headers?: Record<string, string>;
        };
        if (req.method !== 'GET' && req.method !== 'POST') return;
        const ct = Object.entries(req.headers ?? {}).find(
          ([h]) => h.toLowerCase() === 'content-type',
        )?.[1];
        this.pending.set(key, {
          method: req.method,
          url: req.url,
          ...(req.postData === undefined ? {} : { body: req.postData }),
          ...(ct === undefined ? {} : { content_type: ct }),
        });
        return;
      }
      case 'Network.responseReceived': {
        this.lastActivity = Date.now();
        const r = this.pending.get(key);
        const res = p['response'] as { status: number; mimeType: string };
        if (r !== undefined) Object.assign(r, { status: res.status, mime: res.mimeType });
        return;
      }
      case 'Network.loadingFinished': {
        this.lastActivity = Date.now();
        const r = this.pending.get(key);
        this.pending.delete(key);
        if (r?.status === undefined || this.entries.length >= MAX_ENTRIES) return;
        try {
          const got = (await chrome.debugger.sendCommand(session, 'Network.getResponseBody', {
            requestId: p['requestId'],
          })) as {
            body: string;
            base64Encoded: boolean;
          };
          const body = got.base64Encoded
            ? new TextDecoder().decode(Uint8Array.from(atob(got.body), (c) => c.charCodeAt(0)))
            : got.body;
          if (body.length > MAX_BODY) return;
          this.entries.push({
            request: {
              method: r.method,
              url: r.url,
              ...(r.body === undefined ? {} : { body: r.body }),
              ...(r.content_type === undefined ? {} : { content_type: r.content_type }),
            },
            status: r.status,
            mime: r.mime ?? '',
            body,
          });
        } catch {
          /* body no longer available (navigation): not recorded */
        }
        return;
      }
      default:
        return;
    }
  }
}

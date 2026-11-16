import { describe, expect, it } from 'vitest';
import { parseAppMessage } from './messages.ts';

describe('messages from the app (externally_connectable)', () => {
  it('accepts a ping', () => {
    expect(parseAppMessage({ type: 'ping' })).toEqual({ type: 'ping' });
  });

  it('accepts a reconnaissance request', () => {
    const m = {
      type: 'recon',
      url: 'https://totogaming.am/hy/promotions/all',
      products: ['casino'],
      app_origin: 'http://localhost:3100',
    };
    expect(parseAppMessage(m)).toEqual(m);
  });

  it('accepts a reload request (development: picks up a new build without chrome://extensions)', () => {
    expect(parseAppMessage({ type: 'reload' })).toEqual({ type: 'reload' });
  });

  it('accepts a status question', () => {
    expect(parseAppMessage({ type: 'recon_status', run_id: 'r1' })).toEqual({
      type: 'recon_status',
      run_id: 'r1',
    });
  });

  it('refuses no products, an unknown type, extra keys and a URL that is not http(s)', () => {
    const base = {
      type: 'recon',
      url: 'https://x.am/p',
      products: ['casino'],
      app_origin: 'http://localhost:3100',
    };
    expect(parseAppMessage({ ...base, products: [] })).toBeUndefined();
    expect(parseAppMessage({ ...base, products: ['lottery'] })).toBeUndefined();
    expect(parseAppMessage({ type: 'eval', code: '1' })).toBeUndefined();
    expect(parseAppMessage({ ...base, extra: 1 })).toBeUndefined();
    expect(parseAppMessage({ ...base, url: 'javascript:alert(1)' })).toBeUndefined();
    expect(parseAppMessage({ ...base, url: 'file:///etc/passwd' })).toBeUndefined();
    expect(parseAppMessage('ping')).toBeUndefined();
  });
});

import { describe, expect, it } from 'vitest';
import { reconMessage } from './learn.ts';

describe('reconMessage (the G4 "Learn this site" form)', () => {
  it('builds the message the extension expects', () => {
    expect(
      reconMessage(
        ' https://totogaming.am/hy/promotions/all ',
        ['casino', 'sports_betting'],
        'http://localhost:3100',
      ),
    ).toEqual({
      ok: true,
      message: {
        type: 'recon',
        url: 'https://totogaming.am/hy/promotions/all',
        products: ['casino', 'sports_betting'],
        app_origin: 'http://localhost:3100',
      },
    });
  });

  it('asks for a web address and at least one product', () => {
    expect(reconMessage('totogaming.am', ['casino'], 'http://localhost:3100')).toEqual({
      ok: false,
      error: 'Enter the full address, starting with https://',
    });
    expect(reconMessage('https://totogaming.am', [], 'http://localhost:3100')).toEqual({
      ok: false,
      error: 'Choose at least one product',
    });
  });
});

import { describe, expect, it } from 'vitest';
import { keepNumber, parseMax } from './number-input.ts';

describe('keepNumber (a numbers-only input, typed or pasted)', () => {
  it('keeps a number with one decimal point', () => {
    expect(keepNumber('35', '3')).toBe('35');
    expect(keepNumber('12.5', '12.')).toBe('12.5');
    expect(keepNumber('', '3')).toBe('');
  });

  it('reads a decimal comma as a point, never as a ten times bigger number', () => {
    expect(keepNumber('35,5', '')).toBe('35.5');
    expect(keepNumber('35,', '35')).toBe('35.');
  });

  it('accepts a pasted number with spaces around it or a trailing "x"', () => {
    expect(keepNumber(' 35 ', '')).toBe('35');
    expect(keepNumber('35x', '')).toBe('35');
    expect(keepNumber('35 X', '')).toBe('35');
  });

  it('ignores a letter, sign or second point typed one by one', () => {
    expect(keepNumber('3a', '3')).toBe('3');
    expect(keepNumber('35x', '35')).toBe('35');
    expect(keepNumber('-35', '35')).toBe('35');
    expect(keepNumber('3.5.', '3.5')).toBe('3.5');
  });

  it('refuses a pasted value that is not one number, keeping what was there', () => {
    for (const pasted of ['1e3', '40x–50x', '40 50', 'about 35', '-40', '1.2.3', 'x35']) {
      expect(keepNumber(pasted, '30'), pasted).toBe('30');
    }
  });

  it('without the previous value, keeps the digits and the first point', () => {
    expect(keepNumber('35x')).toBe('35');
    expect(keepNumber('35,5')).toBe('35.5');
    expect(keepNumber('1.2.3')).toBe('1.23');
  });
});

describe('parseMax', () => {
  it('reads a positive number, with or without the "x" that stored forms may carry', () => {
    expect(parseMax('35')).toBe(35);
    expect(parseMax('35x')).toBe(35);
    expect(parseMax('35 X')).toBe(35);
    expect(parseMax(' 12.5 ')).toBe(12.5);
  });

  it('reads the half-typed numbers the input lets through', () => {
    expect(parseMax('35.')).toBe(35);
    expect(parseMax('.5')).toBe(0.5);
  });

  it('refuses zero, empty and anything that is not a number', () => {
    for (const raw of ['', '0', '0.0', '.', 'x', 'lots', '35xx', '-5', '1e3']) {
      expect(parseMax(raw), raw).toBeUndefined();
    }
  });
});

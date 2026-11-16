import { describe, expect, it } from 'vitest';
import {
  normaliseSpace,
  pageTitle,
  reduceHtml,
  reductionStats,
  inPageOrder,
  untraceableLines,
} from './reduce.ts';

describe('reduceHtml', () => {
  it('drops script, style, noscript, svg and template content', () => {
    const html =
      '<html><head><title>T</title><style>.a{}</style></head><body>' +
      '<script>var token = 1;</script><noscript>enable js</noscript>' +
      '<svg><text>icon</text></svg><template><p>hidden tpl</p></template>' +
      '<p>Visible</p></body></html>';
    expect(reduceHtml(html)).toBe('Visible');
  });

  it('does not show the doctype as text', () => {
    expect(reduceHtml('<!doctype html>\n<html><body><p>Visible</p></body></html>')).toBe('Visible');
    expect(reduceHtml('<!DOCTYPE html PUBLIC "x"><p>Visible</p>')).toBe('Visible');
  });

  it('puts block elements on their own lines and joins inline text', () => {
    const html = '<div><p>Get <b>10%</b> back</p><p>Max <span>€50</span></p></div>';
    expect(reduceHtml(html)).toBe('Get 10% back\nMax €50');
  });

  it('marks headings and list items', () => {
    const html =
      '<h1>Welcome</h1><h3>How to qualify?</h3><ul><li>Sign up</li><li>Deposit £10</li></ul>';
    expect(reduceHtml(html)).toBe('# Welcome\n\n### How to qualify?\n- Sign up\n- Deposit £10');
  });

  it('decodes HTML entities', () => {
    expect(reduceHtml('<p>Terms &amp; conditions &euro;5 &lt;18&gt;</p>')).toBe(
      'Terms & conditions €5 <18>',
    );
  });

  it('shows images by alt text, or by file name when alt is empty', () => {
    const html =
      '<img src="/a/b/welcome-offer.webp?v=2" alt="Welcome offer"><img src="https://x.com/i/promo-1.png" alt="">';
    expect(reduceHtml(html)).toBe('[image: Welcome offer]\n[image file: promo-1.png]');
  });

  it('turns <br> into a line break and collapses whitespace and blank lines', () => {
    const html = '<p>Line   one<br>Line\n\t two</p>\n\n\n<div></div><div>  </div><p>Three</p>';
    expect(reduceHtml(html)).toBe('Line one\nLine two\nThree');
  });

  it('keeps table cells apart', () => {
    const html =
      '<table><tr><td>Legs</td><td>Boost</td></tr><tr><td>4</td><td>5%</td></tr></table>';
    expect(reduceHtml(html)).toBe('Legs | Boost\n4 | 5%');
  });

  it('keeps one table row on one line when its cells hold paragraphs, breaks or images', () => {
    const html =
      '<table><tr><td><p><b>Level</b></p></td><td><p>Min points</p><p>last week</p></td>' +
      '<td><p>Rate</p></td></tr><tr><td><p><span>1 (Athlete)</span></p></td>' +
      '<td><div>min<br>500</div></td><td><img alt="badge"><p>10%</p></td></tr></table>';
    expect(reduceHtml(html)).toBe(
      'Level | Min points last week | Rate\n1 (Athlete) | min 500 | [image: badge] 10%',
    );
  });

  it('starts a new line after a table, as before', () => {
    const html = '<p>Before</p><table><tr><td><p>A</p></td><td>B</td></tr></table><p>After</p>';
    expect(reduceHtml(html)).toBe('Before\nA | B\nAfter');
  });

  it('repeats a merged cell (rowspan) on every row it covers, in its own column', () => {
    const html =
      '<table><tbody><tr><th>Place</th><th>Points</th><th>Bonus</th></tr>' +
      '<tr><td>1</td><td>2000</td><td rowspan="2"><p>10,000 x3</p></td></tr>' +
      '<tr><td>2</td><td>1800</td></tr>' +
      '<tr><td>3</td><td>1600</td><td>5,000 x3</td></tr></tbody></table>';
    expect(reduceHtml(html)).toBe(
      'Place | Points | Bonus\n1 | 2000 | 10,000 x3\n2 | 1800 | 10,000 x3\n3 | 1600 | 5,000 x3',
    );
  });

  it('keeps a merged first column in front of the row it covers', () => {
    const html =
      '<table><tr><td rowspan="2">Level 1</td><td>Task A</td></tr><tr><td>Task B</td></tr></table>';
    expect(reduceHtml(html)).toBe('Level 1 | Task A\nLevel 1 | Task B');
  });
});

describe('reductionStats', () => {
  it('reports bytes in, bytes out and the share removed', () => {
    expect(reductionStats('<p>abc</p>', 'abc')).toEqual({ inBytes: 10, outBytes: 3, ratio: 0.7 });
  });

  it('counts bytes, not characters', () => {
    expect(reductionStats('€', '€').inBytes).toBe(3);
  });
});

describe('normaliseSpace', () => {
  it('collapses every run of whitespace to one space and trims', () => {
    expect(normaliseSpace('  a\n\n b\t c  ')).toBe('a b c');
  });
});

describe('untraceableLines', () => {
  const text =
    '# Welcome Offer\n[image: banner]\n- Deposit £10\nCLAIM NOW\n- Get 50 spins | 7 days';

  it('accepts raw_text whose lines appear in page order, without markers or skipped lines', () => {
    expect(untraceableLines('Welcome Offer\nDeposit £10\nGet 50 spins', text)).toEqual([]);
  });

  it('accepts lines that differ only in whitespace', () => {
    expect(untraceableLines('Welcome   Offer\n\n  Deposit £10 ', text)).toEqual([]);
  });

  it('reports a line that is not on the page', () => {
    expect(untraceableLines('Welcome Offer\nDeposit £20', text)).toEqual(['Deposit £20']);
  });

  it('reports a line that appears only out of order', () => {
    expect(untraceableLines('Deposit £10\nWelcome Offer', text)).toEqual(['Welcome Offer']);
  });

  it('treats an empty raw_text as untraceable', () => {
    expect(untraceableLines('  ', text)).toEqual(['(empty raw_text)']);
  });
});

describe('inPageOrder', () => {
  const text = '# Welcome Offer\n- Deposit £10\nCLAIM NOW\n- Get 50 spins | 7 days';

  it('puts raw_text lines that are all on the page into page order', () => {
    expect(inPageOrder('Get 50 spins\nWelcome Offer\nDeposit £10', text)).toBe(
      'Welcome Offer\nDeposit £10\nGet 50 spins',
    );
  });

  it('returns undefined when a line is not on the page', () => {
    expect(inPageOrder('Get 50 spins\nDeposit £20', text)).toBeUndefined();
  });
});

describe('pageTitle', () => {
  it('reads the document title, decoded and trimmed', () => {
    expect(pageTitle('<html><head><title> Bingo &amp; More | Mecca </title></head></html>')).toBe(
      'Bingo & More | Mecca',
    );
  });

  it('is empty when there is no title', () => {
    expect(pageTitle('<p>no head</p>')).toBe('');
  });
});

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import {
  ChainOfThought,
  ChainOfThoughtContent,
  ChainOfThoughtHeader,
  ChainOfThoughtStep,
} from './chain-of-thought.tsx';
import { Message, MessageContent, MessageResponse } from './message.tsx';
import { PromptInputSubmit } from './prompt-input.tsx';

/** The AI Elements parts the chat is built from (spec §8, decision C5). */
describe('PromptInputSubmit', () => {
  it('is a Send submit button when no turn runs', () => {
    const html = renderToStaticMarkup(
      <PromptInputSubmit status="ready" onStop={() => {}} stopLabel="Stop">
        Send
      </PromptInputSubmit>,
    );
    expect(html).toMatch(/type="submit"/);
    expect(html).toMatch(/>Send</);
    expect(html).not.toMatch(/ disabled=""/);
  });

  it.each(['submitted', 'streaming'] as const)('becomes Stop while a turn is %s', (status) => {
    const html = renderToStaticMarkup(
      <PromptInputSubmit status={status} onStop={() => {}} stopLabel="Stop" disabled>
        Send
      </PromptInputSubmit>,
    );
    expect(html).toMatch(/type="button"/);
    expect(html).toMatch(/Stop</);
    // Stop stays usable even when Send would be disabled (an empty field).
    expect(html).not.toMatch(/ disabled=""/);
  });

  it("without onStop a running turn shows the button's own submitting state", () => {
    const html = renderToStaticMarkup(
      <PromptInputSubmit status="streaming" stopLabel="Stop">
        Send
      </PromptInputSubmit>,
    );
    expect(html).toMatch(/type="submit"/);
    expect(html).toMatch(/aria-busy="true"/);
    expect(html).toMatch(/ disabled=""/);
    expect(html).toMatch(/data-spinner/);
  });
});

describe('ChainOfThoughtStep', () => {
  const steps = (
    <ChainOfThought defaultOpen>
      <ChainOfThoughtHeader>Working</ChainOfThoughtHeader>
      <ChainOfThoughtContent>
        <ChainOfThoughtStep status="complete" label="Read the promotion" />
        <ChainOfThoughtStep status="active" label="Thinking" />
      </ChainOfThoughtContent>
    </ChainOfThought>
  );

  it('turns the loader on the running step only, marked as the current step', () => {
    const html = renderToStaticMarkup(steps);
    expect(html.match(/animate-spin/g)).toHaveLength(1);
    expect(html).toMatch(
      /aria-current="step"[^>]*data-status="active"|data-status="active"[^>]*aria-current="step"/,
    );
    expect(html).not.toMatch(/data-spinner/);
  });

  it('lists the steps in order, so a screen reader hears their count', () => {
    const html = renderToStaticMarkup(steps);
    expect(html).toMatch(/<ol[^>]*>\s*<li[^>]*data-status="complete"/);
    expect(html.match(/<li/g)).toHaveLength(2);
  });

  it('shows a done step with a check in a text colour, never a green tick (§7a)', () => {
    const html = renderToStaticMarkup(steps);
    expect(html).toMatch(/lucide-check/);
    expect(html).not.toMatch(/text-success/);
  });

  it('hides the steps when closed', () => {
    const html = renderToStaticMarkup(
      <ChainOfThought>
        <ChainOfThoughtHeader>Worked for 6 s</ChainOfThoughtHeader>
        <ChainOfThoughtContent>
          <ChainOfThoughtStep status="complete" label="Read the promotion" />
        </ChainOfThoughtContent>
      </ChainOfThought>,
    );
    expect(html).toMatch(/Worked for 6 s/);
    expect(html).not.toMatch(/Read the promotion/);
  });
});

describe('MessageResponse', () => {
  it('renders the reply as markdown inside an assistant message', () => {
    const html = renderToStaticMarkup(
      <Message from="assistant">
        <MessageContent>
          <MessageResponse>{'Wagering is **40x** now.'}</MessageResponse>
        </MessageContent>
      </Message>,
    );
    expect(html).toMatch(/data-role="assistant"/);
    expect(html).toMatch(/40x/);
    expect(html).toMatch(/<strong|data-streamdown="strong"/);
  });

  /**
   * The markdown styles target Streamdown's elements (streamdown 2.8.1): bold is a span marked
   * data-streamdown="strong"; headings, lists, quotes, code, links and tables are real elements.
   */
  it('styles every markdown element through a selector that matches what Streamdown renders', () => {
    const html = renderToStaticMarkup(
      <MessageResponse>
        {[
          '# H1',
          '## H2',
          '### H3',
          '**bold** [link](https://a.example) `code`',
          '- a',
          '',
          '1. one',
          '',
          '> quote',
          '',
          '```',
          'block',
          '```',
          '',
          '| A | B |',
          '|---|---|',
          '| 1 | 2 |',
        ].join('\n')}
      </MessageResponse>,
    );
    const root = (/^<div class="([^"]*)"/.exec(html)?.[1] ?? '')
      .replaceAll('&amp;', '&')
      .replaceAll('&gt;', '>');
    expect(root).toContain('[&_[data-streamdown=strong]]:text-primary');
    expect(html).toMatch(/<span[^>]*data-streamdown="strong"[^>]*>bold</);
    expect(root).not.toContain('[&_strong]');
    for (const tag of [
      'h1',
      'h2',
      'h3',
      'a',
      'ul',
      'ol',
      'blockquote',
      'code',
      'pre',
      'table',
      'th',
      'td',
    ]) {
      expect(root, tag).toContain(`[&_${tag}]:`);
      expect(html, tag).toMatch(new RegExp(`<${tag}[ >]`));
    }
  });

  /**
   * Competitor text is in the model's context, so a reply may carry injected markup. An image (or
   * any element that fetches a URL) would send data out without a click; raw HTML could run code.
   */
  it('renders no image, no raw HTML element, no script handler and no javascript: link', () => {
    const reply = [
      '![x](https://e.example/a.png)',
      '',
      '<img src="https://e.example/b.png">',
      '',
      '<b onclick="x">hi</b>',
      '',
      '[click](javascript:alert(1))',
      '',
      '[site](https://e.example/page)',
    ].join('\n');
    const html = renderToStaticMarkup(<MessageResponse>{reply}</MessageResponse>);
    expect(html).not.toMatch(/<img/);
    expect(html).not.toMatch(/<b[\s>]/);
    expect(html).not.toMatch(/<[a-z][^>]*\sonclick/i);
    expect(html).not.toMatch(/javascript:/);
    expect(html).not.toMatch(/src="https:\/\/e\.example/);
    // Raw HTML stays visible as text, so nothing silently disappears.
    expect(html).toMatch(/&lt;img src=/);
    // An ordinary link still works and opens without handing over the opener.
    expect(html).toMatch(/href="https:\/\/e\.example\/page"/);
    expect(html).toMatch(/rel="[^"]*noopener[^"]*"/);
    expect(html).toMatch(/rel="[^"]*noreferrer[^"]*"/);
    // What was blocked is marked with tokens, never the palette greys Tailwind does not have here.
    expect(html).not.toMatch(/\b(?:bg|text)-gray-/);
  });

  it("opens every link in a new tab, and keeps a path on this site (a line's draft)", () => {
    const reply = [
      '[Spring offer](https://www.vbet.am/hy/promotions/all/1120842)',
      '',
      '[Reward for signing up](/compare/casino/signup_reward/free_spins?tab=draft)',
      '',
      '[elsewhere](//evil.example/x)',
      '',
      '[up](/\\evil.example)',
    ].join('\n');
    const html = renderToStaticMarkup(<MessageResponse>{reply}</MessageResponse>);
    expect(html).toMatch(/href="https:\/\/www\.vbet\.am\/hy\/promotions\/all\/1120842"/);
    expect(html).toMatch(/href="\/compare\/casino\/signup_reward\/free_spins\?tab=draft"/);
    // A protocol-relative or backslash address never leaves this site: it ends up a path here.
    const hrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? '');
    for (const href of hrefs) expect(href).toMatch(/^(?:https:\/\/www\.vbet\.am\/|\/(?![/\\]))/);
    const links = html.match(/<a\s[^>]*href=[^>]*>/g) ?? [];
    expect(links.length).toBeGreaterThanOrEqual(2);
    for (const link of links) {
      expect(link).toMatch(/target="_blank"/);
      expect(link).toMatch(/rel="[^"]*noopener[^"]*"/);
    }
  });

  it('keeps links to http, https, mail and in-page fragments only', () => {
    const reply = [
      '[x](xmpp:a@b.c)',
      '',
      '[y](irc://e.example/c)',
      '',
      '[z](blob:https://e.example/id)',
      '',
      '[mail](mailto:team@e.example)',
      '',
      '[top](#top)',
      '',
      '[site](https://e.example/page)',
    ].join('\n');
    const html = renderToStaticMarkup(<MessageResponse>{reply}</MessageResponse>);
    expect(html).not.toMatch(/href="(?:xmpp|irc|blob):/);
    expect(html).toMatch(/href="mailto:team@e\.example"/);
    expect(html).toMatch(/href="#top"/);
    expect(html).toMatch(/href="https:\/\/e\.example\/page"/);
    // A dropped address leaves its text in an <a> with no href: not a link, styled as plain text.
    expect(html.match(/<a\s[^>]*href=/g)).toHaveLength(3);
    expect(html).not.toMatch(/\b(?:bg|text)-gray-/);
  });
});

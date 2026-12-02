'use client';

import { type ComponentProps, memo } from 'react';
import { Streamdown, type StreamdownProps, defaultRehypePlugins } from 'streamdown';
import { cn } from '@/lib/cn.ts';

/** Who wrote a chat message: the operator or the assistant. */
export type MessageRole = 'user' | 'assistant';

export type MessageProps = ComponentProps<'div'> & {
  readonly from: MessageRole;
};

/**
 * AI Elements message, restyled to BetPromo: one message in the chat. The operator's own messages
 * sit on the right, the assistant's on the left, as in the chat panel before it.
 */
export function Message({ className, from, ...props }: MessageProps) {
  return (
    <div
      data-role={from}
      className={cn(
        'group flex w-full max-w-[85%] flex-col gap-1',
        from === 'user' ? 'ml-auto items-end' : 'mr-auto items-start',
        className,
      )}
      {...props}
    />
  );
}

export type MessageContentProps = ComponentProps<'div'>;

/**
 * The text block of a message: the operator's on the muted teal, the assistant's on the page
 * colour, both card radius (the chat panel's look). Body text stays at WCAG AA on both.
 */
export function MessageContent({ className, ...props }: MessageContentProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 max-w-full flex-col gap-2 overflow-hidden rounded-md px-3 py-2 text-sm leading-relaxed',
        'group-data-[role=user]:whitespace-pre-wrap group-data-[role=user]:bg-accent-muted group-data-[role=user]:text-primary',
        'group-data-[role=assistant]:bg-canvas group-data-[role=assistant]:text-secondary',
        className,
      )}
      {...props}
    />
  );
}

/**
 * Markdown as BetPromo text. Streamdown's own Tailwind classes are not compiled into the app (its
 * package is not a Tailwind source), so every element it renders is styled here from the tokens.
 */
const MARKDOWN = cn(
  // One column no wider than the message: a wide child scrolls, it never widens the chat.
  'grid grid-cols-[minmax(0,1fr)] gap-2 [&>*]:my-0',
  // Streamdown renders bold as <span data-streamdown="strong">, not <strong>.
  '[&_[data-streamdown=strong]]:font-semibold [&_[data-streamdown=strong]]:text-primary',
  '[&_a]:text-accent-text [&_a]:underline [&_a]:underline-offset-2',
  // A link whose address was dropped (see safeUrl) has no href: show it as plain text.
  '[&_a:not([href])]:font-normal [&_a:not([href])]:text-inherit [&_a:not([href])]:no-underline',
  '[&_ul]:grid [&_ul]:list-disc [&_ul]:gap-1 [&_ul]:pl-5',
  '[&_ol]:grid [&_ol]:list-decimal [&_ol]:gap-1 [&_ol]:pl-5',
  '[&_h1]:text-base [&_h1]:font-semibold [&_h1]:text-primary',
  '[&_h2]:text-sm [&_h2]:font-semibold [&_h2]:text-primary',
  '[&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-primary',
  '[&_blockquote]:border-l-2 [&_blockquote]:border-default [&_blockquote]:pl-3',
  // Every border Streamdown draws (its `border` and `divide-y` take currentColor when their own
  // colour class is not compiled) uses the subtle rule; the quote above keeps its own colour.
  '[&_*]:border-subtle',
  '[&_code]:font-mono [&_code]:text-small',
  '[&_pre]:overflow-x-auto [&_pre]:rounded-sm [&_pre]:bg-elevated [&_pre]:p-3',
  // A wide table scrolls sideways inside its own box (second user test, 2026-12-02: a table
  // pushed the whole chat sideways and cut off every later message).
  '[&_[data-streamdown=table-wrapper]]:min-w-0 [&_[data-streamdown=table-wrapper]]:max-w-full',
  // Only sideways: the box around a table scrolls left and right, never up and down, so every
  // row shows at full height (third user test, 2026-12-02: rows hid behind a small scroll box).
  '[&_div:has(>table)]:max-h-none [&_div:has(>table)]:max-w-full [&_div:has(>table)]:overflow-x-auto [&_div:has(>table)]:overflow-y-hidden',
  '[&_table]:w-max [&_table]:min-w-full [&_table]:text-small',
  '[&_th]:py-1 [&_th]:pr-3 [&_th]:text-left [&_th]:font-medium [&_th]:text-tertiary',
  '[&_td]:border-t [&_td]:py-1 [&_td]:pr-3 [&_td]:align-top',
);

type RehypePlugin = NonNullable<StreamdownProps['rehypePlugins']>[number];

/** One of Streamdown's default rehype plugins; a missing one fails loudly instead of quietly. */
function streamdownPlugin(name: string): RehypePlugin {
  const entry = defaultRehypePlugins[name];
  if (entry === undefined) throw new Error(`Streamdown has no "${name}" rehype plugin`);
  return entry;
}

/** The harden plugin itself, without Streamdown's permissive options. */
function hardenPlugin() {
  const entry = streamdownPlugin('harden');
  const plugin = Array.isArray(entry) ? entry[0] : entry;
  if (typeof plugin !== 'function') throw new Error('Streamdown\'s "harden" is not a plugin');
  return plugin;
}

/**
 * Competitor text is in the model's context every turn, so a reply may carry injected markup.
 * Streamdown's defaults parse raw HTML (`raw`) and let images load from any URL; an image would
 * send data out without a click. Here raw HTML is not parsed (it shows as text) and images are
 * blocked; what was blocked is marked in the tertiary text colour. Link protocols are limited by
 * `safeUrl` below (harden's own list also allows irc, xmpp and blob).
 */
const REHYPE_PLUGINS: RehypePlugin[] = [
  streamdownPlugin('sanitize'),
  streamdownPlugin('undoubleClobberPrefix'),
  [
    hardenPlugin(),
    {
      allowedImagePrefixes: [],
      allowDataImages: false,
      allowedLinkPrefixes: ['*'],
      blockedImageClass: 'text-tertiary',
      blockedLinkClass: 'text-tertiary',
    },
  ],
];

const SAFE_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:', 'mailto:']);

/**
 * Keeps a link or image address only when it is http, https or mail, a fragment on this page
 * (`#top`), or a path on this site (`/compare/casino/deposit_offer/bonus?tab=draft`, a line's draft the chat names); any
 * other address is dropped and its link shows as plain text. `//host` and `/\host` leave the site,
 * so they are not paths here.
 */
function safeUrl(url: string): string | null {
  const trimmed = url.trim();
  if (trimmed.startsWith('#')) return trimmed;
  if (/^\/(?![/\\])/.test(trimmed)) return trimmed;
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
  return scheme !== null && SAFE_PROTOCOLS.has(`${(scheme[1] ?? '').toLowerCase()}:`)
    ? trimmed
    : null;
}

export type MessageResponseProps = ComponentProps<typeof Streamdown>;

/**
 * The assistant's reply, rendered from markdown as it streams in. Raw HTML, images and unsafe link
 * addresses are off (see above), after the caller's props so they cannot be turned back on. Copy and download buttons on code and tables are off, and links open without
 * Streamdown's confirmation modal: both would bring in Streamdown's own styling.
 */
export const MessageResponse = memo(function MessageResponse({
  className,
  ...props
}: MessageResponseProps) {
  return (
    <Streamdown
      controls={false}
      linkSafety={{ enabled: false }}
      {...props}
      rehypePlugins={REHYPE_PLUGINS}
      urlTransform={safeUrl}
      disallowedElements={['img']}
      className={cn(MARKDOWN, className)}
    />
  );
});

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { DesktopOnly } from '@/components/shell/desktop-only.tsx';
import { Badge } from '@/components/ui/badge.tsx';
import { Button } from '@/components/ui/button.tsx';
import { LineBadge } from '@/components/ui/line-badge.tsx';
import { VerticalBadge } from '@/components/ui/vertical-badge.tsx';
import {
  ANSWER,
  CALCULATOR,
  CHAT,
  CLOSING,
  GAP,
  HERO,
  HONESTY,
  SAMPLE,
  SOON,
  STEPS,
} from './copy.ts';

/** Every screenshot is 1680 x 1000 CSS pixels, captured at 2x. */
const SHOT_WIDTH = 3360;
const SHOT_HEIGHT = 2000;

/**
 * The landing page (spec stage 00, design brief §8 screen 1). The only screen with marketing
 * aesthetics. Static: no auth, no database call. Draft, S10e.
 */
export default function LandingPage() {
  return (
    <DesktopOnly>
      <div className="min-h-screen bg-canvas">
        <Header />
        <main className="mx-auto flex max-w-[1180px] flex-col gap-20 px-10 pt-10 pb-20">
          <Hero />
          <Steps />
          <Gap />
          <Calculator />
          <Chat />
          <Answer />
          <Honesty />
          <Soon />
          <Closing />
        </main>
        <footer className="border-t border-default">
          <div className="mx-auto flex max-w-[1180px] items-center justify-between px-10 py-6 text-small text-tertiary">
            <span className="font-semibold tracking-tight text-secondary">BetPromoAI</span>
            <span>{CLOSING.body}</span>
          </div>
        </footer>
      </div>
    </DesktopOnly>
  );
}

function Ctas() {
  return (
    <div className="flex items-center gap-3">
      <Button asChild>
        <Link href="/sign-up">{HERO.startFree}</Link>
      </Button>
      <Button asChild variant="secondary">
        <Link href="/sign-in">{HERO.logIn}</Link>
      </Button>
    </div>
  );
}

function Header() {
  return (
    <header className="border-b border-default bg-surface">
      <div className="mx-auto flex h-16 max-w-[1180px] items-center justify-between px-10">
        <span className="text-lg font-semibold tracking-tight text-primary">BetPromoAI</span>
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/sign-in">{HERO.logIn}</Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/sign-up">{HERO.startFree}</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-center gap-14 pt-8">
      <div className="flex flex-col gap-6">
        <h1 className="text-5xl leading-[1.1] font-bold tracking-tight text-primary">
          {HERO.title}
        </h1>
        <p className="max-w-[34rem] text-lg leading-7 text-secondary">{HERO.lead}</p>
        <Ctas />
      </div>
      <SampleCard />
    </section>
  );
}

function SampleCard() {
  return (
    <figure className="flex flex-col gap-4 rounded-md bg-surface p-6 shadow-card">
      <figcaption className="flex items-center justify-between text-small text-tertiary">
        <span>{SAMPLE.caption}</span>
        <span>{SAMPLE.competitor}</span>
      </figcaption>
      <div className="flex items-center gap-2">
        <span className="text-base font-semibold text-primary">{SAMPLE.name}</span>
        <VerticalBadge vertical="live_casino" />
      </div>
      <blockquote className="border-l-2 border-accent pl-3 text-small text-secondary italic">
        {SAMPLE.quote}
      </blockquote>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {SAMPLE.fields.map((f) => (
          <Field key={f.label} label={f.label}>
            <span className="text-primary">{f.value}</span>
          </Field>
        ))}
        <Field label={SAMPLE.notStated.label}>
          <span className="text-tertiary">{SAMPLE.notStated.value}</span>
        </Field>
      </dl>
    </figure>
  );
}

function Field({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    <>
      <dt className="text-tertiary">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function SectionTitle({ title, lead }: { readonly title: string; readonly lead?: string }) {
  return (
    <div className="mb-6 flex max-w-[44rem] flex-col gap-2">
      <h2 className="text-2xl font-bold tracking-tight text-primary">{title}</h2>
      {lead === undefined ? null : <p className="text-base text-secondary">{lead}</p>}
    </div>
  );
}

function Steps() {
  return (
    <section>
      <SectionTitle title={STEPS.title} />
      <ol className="grid grid-cols-3 gap-5">
        {STEPS.items.map((s, i) => (
          <li key={s.title} className="flex flex-col gap-3 rounded-md bg-surface p-6 shadow-card">
            <span className="flex size-8 items-center justify-center rounded-sm bg-accent-muted text-sm font-bold text-accent-text">
              {i + 1}
            </span>
            <span className="text-base font-semibold text-primary">{s.title}</span>
            <span className="text-sm text-secondary">{s.body}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Shot({ src, alt }: { readonly src: string; readonly alt: string }) {
  return (
    <Image
      src={src}
      alt={alt}
      width={SHOT_WIDTH}
      height={SHOT_HEIGHT}
      sizes="1100px"
      className="h-auto w-full rounded-md border border-default shadow-card"
    />
  );
}

function Gap() {
  return (
    <section className="flex flex-col gap-6">
      <SectionTitle title={GAP.title} lead={GAP.lead} />
      <div className="overflow-hidden rounded-md bg-surface shadow-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-default text-left text-small text-tertiary">
              <th className="px-6 py-3 font-medium">{GAP.columns.line}</th>
              {GAP.columns.competitors.map((name) => (
                <th key={name} className="px-6 py-3 font-medium">
                  {name}
                </th>
              ))}
              <th className="px-6 py-3 font-medium">{GAP.columns.you}</th>
              <th className="px-6 py-3" />
            </tr>
          </thead>
          <tbody>
            {GAP.rows.map((r) => (
              <tr
                key={r.line}
                className={`border-b border-subtle last:border-0 ${r.status === 'gap' ? 'bg-warning-subtle' : ''}`}
              >
                <td className="px-6 py-4 font-medium text-primary">{r.line}</td>
                {r.competitors.map((value, i) => (
                  <td key={GAP.columns.competitors[i]} className="px-6 py-4 text-secondary">
                    {value}
                  </td>
                ))}
                <td className="px-6 py-4 text-secondary">{r.you}</td>
                <td className="px-6 py-4 text-right">
                  <LineBadge status={r.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Shot src={GAP.shot.src} alt={GAP.shot.alt} />
    </section>
  );
}

/** A feature told in a few points, with its screenshot below. */
function Feature({
  title,
  lead,
  points,
  shot,
}: {
  readonly title: string;
  readonly lead: string;
  readonly points: readonly string[];
  readonly shot: { readonly src: string; readonly alt: string };
}) {
  return (
    <section className="flex flex-col gap-6">
      <SectionTitle title={title} lead={lead} />
      <ul className="grid grid-cols-2 gap-x-10 gap-y-3">
        {points.map((point) => (
          <li key={point} className="border-l-2 border-accent pl-3 text-sm text-secondary">
            {point}
          </li>
        ))}
      </ul>
      <Shot src={shot.src} alt={shot.alt} />
    </section>
  );
}

function Calculator() {
  return <Feature {...CALCULATOR} />;
}

function Chat() {
  return <Feature {...CHAT} />;
}

function Answer() {
  return (
    <section>
      <SectionTitle title={ANSWER.title} />
      <div className="grid grid-cols-2 gap-5">
        {ANSWER.items.map((a) => (
          <div key={a.title} className="flex flex-col gap-2 rounded-md bg-surface p-6 shadow-card">
            <span className="text-base font-semibold text-primary">{a.title}</span>
            <span className="text-sm text-secondary">{a.body}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Honesty() {
  return (
    <section className="rounded-md border border-default bg-surface p-8">
      <h2 className="mb-4 text-2xl font-bold tracking-tight text-primary">{HONESTY.title}</h2>
      <ul className="grid grid-cols-3 gap-6">
        {HONESTY.items.map((item) => (
          <li key={item} className="border-l-2 border-accent pl-3 text-sm text-secondary">
            {item}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Soon() {
  return (
    <section>
      <SectionTitle title={SOON.title} />
      <div className="grid grid-cols-2 gap-5">
        {SOON.items.map((s) => (
          <div
            key={s.title}
            className="flex flex-col gap-2 rounded-md border border-dashed border-strong p-6"
          >
            <SoonBadge>
              <span className="text-base font-semibold text-primary">{s.title}</span>
            </SoonBadge>
            <span className="text-sm text-secondary">{s.body}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section className="flex items-center justify-between rounded-md bg-surface p-10 shadow-card">
      <div className="flex flex-col gap-2">
        <h2 className="text-2xl font-bold tracking-tight text-primary">{CLOSING.title}</h2>
        <div className="flex items-center gap-2">
          <VerticalBadge vertical="casino" />
          <VerticalBadge vertical="live_casino" />
          <Badge>desktop</Badge>
        </div>
      </div>
      <Ctas />
    </section>
  );
}

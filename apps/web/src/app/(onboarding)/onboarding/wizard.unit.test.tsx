import { redirect } from 'next/navigation';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { FORBIDDEN_CLAIMS, forbiddenClaimsIn } from '@/copy/forbidden.ts';
import type { OnboardingDraft } from '@/onboarding/draft.ts';
import { DRAFT_KEY } from '@/onboarding/draft.ts';
import { MAX_UPLOAD_FILES } from '@/uploads/limits.ts';
import * as copy from './copy.ts';
import { StepCompetitors } from './step-competitors.tsx';
import { StepExtension } from './step-extension.tsx';
import { StepProfile } from './step-profile.tsx';
import { StepReview } from './step-review.tsx';
import { StepSetup } from './step-setup.tsx';
import {
  addCompetitor,
  addLicence,
  allowedStep,
  canOpenStep,
  returnsToReview,
  stepState,
  createFromDraft,
  createLines,
  nextStep,
  stepPath,
  emptyDraft,
  parseStep,
  persistDraft,
  setHasWebsite,
  startStep,
  toggleProduct,
} from './steps.ts';

/** Visible text of static markup: tags removed, the entities React escapes decoded. */
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
const noop = (): void => undefined;
const NOW = new Date('2026-12-01T10:00:00Z');

const comp = (domain: string) => ({ url: `https://${domain}/promotions`, domain });

function filled(overrides: Partial<OnboardingDraft> = {}): OnboardingDraft {
  return {
    ...emptyDraft(NOW),
    company: 'Acme Gaming Ltd',
    region: 'United Kingdom',
    licences: ['UKGC', 'Gibraltar'],
    products: ['casino', 'live_casino'],
    hasWebsite: true,
    promotionsUrl: 'https://acme.example/promotions',
    files: [{ id: '5b0a3e0e-0d52-4c35-8a2c-9f6d2f0b0a01', name: 'q3-promos.pdf', size: 245_760 }],
    competitors: [comp('leovegas.com'), comp('casumo.com')],
    ...overrides,
  };
}

const inputTag = (html: string, id: string): string =>
  new RegExp(`<input[^>]*id="${id}"[^>]*>`).exec(html)?.[0] ?? '';

function memoryStorage(): Storage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, v),
  };
}

describe('step 1 — profile', () => {
  const html = renderToStaticMarkup(
    <StepProfile draft={emptyDraft(NOW)} update={noop} askLicences />,
  );

  it('uses the design brief heading and sub-line', () => {
    expect(text(html)).toContain('Set up your workspace');
    expect(text(html)).toContain(
      'A few details help us tailor promotion suggestions to your market.',
    );
  });

  it('asks no licence while the compliance review is switched off', () => {
    const off = renderToStaticMarkup(
      <StepProfile draft={emptyDraft(NOW)} update={noop} askLicences={false} />,
    );
    expect(text(off)).not.toContain(copy.LICENCES_LABEL);
    expect(off).not.toContain('>UKGC</button>');
    expect(text(off)).not.toContain(copy.ADD_LICENCE);
    expect(text(off)).toContain(copy.COMPANY_LABEL);
    expect(text(off)).toContain(copy.PRODUCTS_LABEL);
  });

  it('enables casino and live casino, and shows the other three disabled with soon', () => {
    for (const p of ['casino', 'live_casino']) {
      const tag = inputTag(html, `product-${p}`);
      expect(tag).toContain('type="checkbox"');
      expect(tag).not.toContain('disabled=""');
    }
    const soon = html.match(/<span[^>]*data-honesty="soon"[\s\S]*?<\/span><\/span>/g) ?? [];
    expect(soon).toHaveLength(3);
    for (const p of ['sports_betting', 'poker', 'bingo']) {
      expect(inputTag(html, `product-${p}`)).toContain('disabled=""');
      expect(soon.some((s) => s.includes(`id="product-${p}"`))).toBe(true);
    }
    expect(text(html)).toContain('soon');
  });

  it('offers UKGC and MGA as toggles and lets any other licence be added', () => {
    expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*>UKGC<\/button>/);
    expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*>MGA<\/button>/);
    expect(text(html)).toContain('+ add');
  });

  it('changes the products line when live casino is toggled', () => {
    const casino = { ...emptyDraft(NOW), products: ['casino' as const] };
    const lineOf = (d: OnboardingDraft) =>
      text(renderToStaticMarkup(<StepProfile draft={d} update={noop} />));

    expect(lineOf(casino)).toContain('1 product type selected — casino promotions will be read.');
    const both = toggleProduct(casino, 'live_casino');
    expect(lineOf(both)).toContain(
      '2 product types selected — casino and live casino promotions will be read.',
    );
    expect(lineOf(toggleProduct(both, 'live_casino'))).toContain('1 product type selected');
  });

  it('a typed licence that is a known one in another case becomes the known code, toggled on', () => {
    // Compliance matches jurisdictions exactly: "ukgc" kept as typed would get no UKGC rule.
    for (const typed of ['ukgc', ' Ukgc ', 'UKGC']) {
      expect(addLicence(emptyDraft(NOW), typed)).toEqual({
        ok: true,
        draft: { ...emptyDraft(NOW), licences: ['UKGC'] },
      });
    }
    expect(addLicence(emptyDraft(NOW), 'mga')).toMatchObject({
      ok: true,
      draft: { licences: ['MGA'] },
    });
    const html = renderToStaticMarkup(
      <StepProfile draft={{ ...emptyDraft(NOW), licences: ['UKGC'] }} update={noop} askLicences />,
    );
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*>UKGC<\/button>/);
    expect(html.match(/>UKGC<\/button>/g)).toHaveLength(1);
  });

  it('another licence is kept as typed (trimmed); one already there, in any case, is refused', () => {
    expect(addLicence(emptyDraft(NOW), ' Gibraltar ')).toMatchObject({
      ok: true,
      draft: { licences: ['Gibraltar'] },
    });
    const held = { ...emptyDraft(NOW), licences: ['UKGC', 'Gibraltar'] };
    expect(addLicence(held, 'ukgc')).toEqual({ ok: false, message: copy.DUPLICATE_LICENCE });
    expect(addLicence(held, 'GIBRALTAR')).toEqual({ ok: false, message: copy.DUPLICATE_LICENCE });
  });

  it('never toggles a product the MVP does not run', () => {
    expect(toggleProduct(emptyDraft(NOW), 'poker').products).toEqual([]);
  });

  it('shows what is missing once the operator tried to continue', () => {
    const errors = text(
      renderToStaticMarkup(<StepProfile draft={emptyDraft(NOW)} update={noop} showErrors />),
    );
    expect(errors).toContain(copy.COMPANY_REQUIRED);
    expect(errors).toContain(copy.REGION_REQUIRED);
    expect(errors).toContain('Choose at least one product type.');
  });
});

describe('step 2 — your setup', () => {
  it('asks about the website and offers the upload with the limits from configuration', () => {
    const html = renderToStaticMarkup(<StepSetup draft={emptyDraft(NOW)} update={noop} />);
    expect(text(html)).toContain('Tell us about your site');
    expect(text(html)).toContain(
      "All optional. If you're still planning your site, skip straight through.",
    );
    expect(text(html)).toContain(`Up to ${String(MAX_UPLOAD_FILES)} files, 5 MB each.`);
    expect(inputTag(html, 'setup-files')).toContain('type="file"');
    expect(inputTag(html, 'setup-files')).not.toContain('disabled=""');
  });

  it('shows each file with its name and size', () => {
    const html = renderToStaticMarkup(<StepSetup draft={filled()} update={noop} />);
    expect(text(html)).toContain('q3-promos.pdf');
    expect(text(html)).toContain('240 KB');
  });

  it(`disables the picker at ${String(MAX_UPLOAD_FILES)} files`, () => {
    const files = Array.from({ length: MAX_UPLOAD_FILES }, (_, i) => ({
      id: `id-${String(i)}`,
      name: `f${String(i)}.pdf`,
      size: 10,
    }));
    const html = renderToStaticMarkup(<StepSetup draft={filled({ files })} update={noop} />);
    expect(inputTag(html, 'setup-files')).toContain('disabled=""');
  });

  it('shows the promotions page field only for an operator with a website', () => {
    const yes = renderToStaticMarkup(<StepSetup draft={filled()} update={noop} />);
    expect(inputTag(yes, 'setup-promotions-url')).toContain('acme.example/promotions');
    const no = renderToStaticMarkup(
      <StepSetup draft={setHasWebsite(filled(), false)} update={noop} />,
    );
    expect(inputTag(no, 'setup-promotions-url')).toBe('');
  });

  it('"Not yet" clears the promotions page from the draft', () => {
    const declined = setHasWebsite(filled(), false);
    expect(declined.hasWebsite).toBe(false);
    expect('promotionsUrl' in declined).toBe(false);
  });
});

describe('step 3 — competitors', () => {
  const render = (draft: OnboardingDraft, limit: number) =>
    renderToStaticMarkup(
      <StepCompetitors draft={draft} update={noop} limit={limit} statuses={{}} />,
    );

  it('uses the heading and names the configured limit', () => {
    const t = text(render(emptyDraft(NOW), 3));
    expect(t).toContain('Add competitors to monitor');
    expect(t).toContain('Paste promotion page URLs. Up to three.');
    expect(text(render(emptyDraft(NOW), 5))).toContain('Up to five.');
  });

  it('allows five chips at limit 5, then disables the input', () => {
    const domains = ['a.com', 'b.com', 'c.com', 'd.com'];
    let draft: OnboardingDraft = { ...emptyDraft(NOW), competitors: domains.map(comp) };
    expect(inputTag(render(draft, 5), 'competitor-url')).not.toContain('disabled=""');
    expect(text(render(draft, 5))).toContain('4 of 5 used');

    const added = addCompetitor(draft, 'https://www.E.com/promos', 5);
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    draft = added.draft;
    expect(draft.competitors.map((c) => c.domain)).toEqual([...domains, 'e.com']);

    const html = render(draft, 5);
    expect(inputTag(html, 'competitor-url')).toContain('disabled=""');
    expect(text(html)).toContain('5 of 5 used');
    expect(addCompetitor(draft, 'f.com', 5)).toMatchObject({ ok: false });
  });

  it('refuses a duplicate and the operator’s own website, with a reason', () => {
    const draft = filled({ competitors: [comp('leovegas.com')] });
    expect(addCompetitor(draft, 'https://www.LeoVegas.com/', 3)).toEqual({
      ok: false,
      message: copy.DUPLICATE_COMPETITOR,
    });
    expect(addCompetitor(draft, 'acme.example', 3)).toEqual({
      ok: false,
      message: copy.OWN_WEBSITE,
    });
  });

  it('stores the URL with https:// and the normalised domain', () => {
    const added = addCompetitor(emptyDraft(NOW), 'LeoVegas.com/promotions', 3);
    expect(added).toMatchObject({ ok: true });
    if (added.ok)
      expect(added.draft.competitors).toEqual([
        { url: 'https://LeoVegas.com/promotions', domain: 'leovegas.com' },
      ]);
  });

  it('says "ready to scan" or "new site" only when the status is known', () => {
    const draft = {
      ...emptyDraft(NOW),
      competitors: [comp('a.com'), comp('b.com'), comp('c.com')],
    };
    const html = renderToStaticMarkup(
      <StepCompetitors
        draft={draft}
        update={noop}
        limit={3}
        statuses={{ 'a.com': 'ready', 'b.com': 'new' }}
      />,
    );
    const chip = (d: string) =>
      text(new RegExp(`<li[^>]*data-domain="${d}"[\\s\\S]*?</li>`).exec(html)?.[0] ?? '');
    expect(chip('a.com')).toContain('ready to scan');
    expect(chip('b.com')).toContain('new site');
    expect(chip('c.com')).toContain('c.com');
    expect(chip('c.com')).not.toContain('ready to scan');
    expect(chip('c.com')).not.toContain('new site');
  });
});

describe('step 4 — extension', () => {
  it('in another browser: the Chrome-only line and no Download button', () => {
    const html = renderToStaticMarkup(<StepExtension extension="not_chrome" />);
    expect(text(html)).toContain(
      'The extension works in Google Chrome only. Open this page in Chrome to install it.',
    );
    expect(text(html)).not.toContain('Download');
    expect(html).not.toContain('/api/extension/download');
  });

  it('in Chrome without the extension: Download, the 4-step guide and the later line', () => {
    const html = renderToStaticMarkup(<StepExtension extension="missing" />);
    expect(text(html)).toContain('Install the browser extension');
    expect(html).toContain('href="/api/extension/download"');
    expect(html.match(/<li/g)).toHaveLength(4);
    expect(text(html)).toContain(
      "Sites that block automated readers can't be read until the extension is installed.",
    );
  });

  it('connected: says so', () => {
    const html = renderToStaticMarkup(<StepExtension extension="connected" />);
    expect(text(html)).toContain('Extension detected — connected');
  });

  it('while checking: a skeleton, no spinner', () => {
    const html = renderToStaticMarkup(<StepExtension extension="checking" />);
    expect(html).toContain('data-skeleton');
    expect(html).not.toContain('animate-spin');
  });
});

describe('step 5 — review', () => {
  const render = (props: Partial<Parameters<typeof StepReview>[0]> = {}) =>
    renderToStaticMarkup(
      <StepReview
        draft={filled()}
        limit={3}
        extension="missing"
        pending={false}
        onCreate={noop}
        showLicences
        {...props}
      />,
    );

  it('lists every value with an Edit link to its step', () => {
    const t = text(render());
    expect(t).toContain('Review your setup');
    expect(t).toContain('Check everything before we create your project.');
    for (const value of [
      'Acme Gaming Ltd',
      'United Kingdom',
      'UKGC, Gibraltar',
      'Casino, Live casino',
      'https://acme.example/promotions',
      'q3-promos.pdf',
      'leovegas.com',
      'casumo.com',
      '2 of 3',
    ])
      expect(t).toContain(value);
    for (const step of [1, 2, 3, 4])
      expect(render()).toContain(`href="/onboarding?step=${String(step)}&amp;review=1"`);
  });

  it('has no licences row while the compliance review is switched off', () => {
    const t = text(render({ showLicences: false }));
    expect(t).not.toContain(copy.ROW_LICENCES);
    expect(t).not.toContain('UKGC, Gibraltar');
    expect(
      render({ showLicences: false, pending: true }).match(/aria-disabled="true"[^>]*>Edit</g),
    ).toHaveLength(6);
  });

  it('shows the extension row as not installed or connected', () => {
    expect(text(render())).toMatch(/Extension\s+Not installed/);
    expect(text(render({ extension: 'connected' }))).toMatch(/Extension\s+Connected/);
  });

  it('shows the draft note and the create button, disabled while pending', () => {
    expect(text(render())).toContain('Saved on this device for 3 days.');
    expect(render()).toMatch(/<button[^>]*>Create project and start generating<\/button>/);
    expect(render({ pending: true })).toMatch(/<button[^>]*disabled=""[^>]*>/);
  });

  it('while create runs, the Edit links are not links: the operator cannot leave step 5', () => {
    const html = render({ pending: true });
    expect(html).not.toContain('href="/onboarding?step=');
    expect(html.match(/aria-disabled="true"[^>]*>Edit</g)).toHaveLength(7);
    expect(text(html)).toContain('Edit');
  });

  it('while a file is still uploading, create is disabled', () => {
    expect(render({ uploading: true })).toMatch(
      /<button[^>]*disabled=""[^>]*>Create project and start generating<\/button>/,
    );
    expect(render({ uploading: false })).not.toMatch(/<button[^>]*disabled=""/);
  });

  it('shows a refusal inline', () => {
    const t = text(render({ error: 'A project already exists.' }));
    expect(t).toContain('A project already exists.');
  });

  it('says plainly when there is no website, no document and no competitor', () => {
    const t = text(
      render({
        draft: setHasWebsite(filled({ files: [], competitors: [], licences: [] }), false),
      }),
    );
    expect(t).toContain(copy.NO_WEBSITE);
    expect(t).toContain(copy.NO_DOCUMENTS);
    expect(t).toContain(copy.NO_COMPETITORS);
    expect(t).toContain(copy.NO_LICENCES);
  });
});

describe('the step in the address', () => {
  it('is absent without ?step=, and step 1 for what is not a step', () => {
    expect(parseStep(undefined)).toBeUndefined();
    expect(parseStep('3')).toBe(3);
    expect(parseStep('9')).toBe(1);
    expect(parseStep(['4', '2'])).toBe(4);
    expect(parseStep('x')).toBe(1);
  });

  it('cannot skip ahead of an incomplete step 1', () => {
    expect(allowedStep(4, emptyDraft(NOW))).toBe(1);
    expect(allowedStep(4, filled({ products: [] }))).toBe(1);
    expect(allowedStep(4, filled({ company: ' ' }))).toBe(1);
    expect(allowedStep(5, filled())).toBe(5);
  });

  it('without ?step=, resumes at the saved step, bounded by the first incomplete step', () => {
    expect(startStep(undefined, filled({ step: 3 }))).toBe(3);
    expect(startStep(undefined, filled({ step: 3, region: '' }))).toBe(1);
    expect(startStep(undefined, emptyDraft(NOW))).toBe(1);
  });

  it('with ?step=, the address wins over the saved step', () => {
    expect(startStep(2, filled({ step: 4 }))).toBe(2);
    expect(startStep(4, filled({ step: 2, products: [] }))).toBe(1);
  });
});

describe('saving the draft', () => {
  it('saves a touched draft with its step', () => {
    const storage = memoryStorage();
    expect(persistDraft(storage, filled(), 3, { touched: true, creating: false }, NOW)).toBe(true);
    expect(JSON.parse(storage.data.get(DRAFT_KEY) ?? '{}')).toMatchObject({
      step: 3,
      company: 'Acme Gaming Ltd',
    });
  });

  it('writes nothing before the operator changed anything', () => {
    const storage = memoryStorage();
    expect(persistDraft(storage, filled(), 1, { touched: false, creating: false }, NOW)).toBe(
      false,
    );
    expect(storage.data.has(DRAFT_KEY)).toBe(false);
  });

  it('writes nothing while create runs: a cleared draft is never written back', () => {
    const storage = memoryStorage();
    expect(persistDraft(storage, filled(), 5, { touched: true, creating: true }, NOW)).toBe(false);
    expect(storage.data.has(DRAFT_KEY)).toBe(false);
  });
});

describe('create from the draft', () => {
  it('clears the draft and keeps it cleared when the action redirects', async () => {
    const storage = memoryStorage();
    storage.setItem(DRAFT_KEY, '{}');
    const create = vi.fn(async () => {
      await Promise.resolve();
      redirect('/scan');
    });
    await expect(createFromDraft(storage, filled(), create, NOW)).rejects.toThrow();
    expect(create).toHaveBeenCalledOnce();
    expect(storage.data.has(DRAFT_KEY)).toBe(false);
  });

  it('saves the draft back and returns the message on a refusal', async () => {
    const storage = memoryStorage();
    const draft = filled();
    const message = await createFromDraft(
      storage,
      draft,
      () => Promise.resolve({ ok: false, message: 'A project already exists.' }),
      NOW,
    );
    expect(message).toBe('A project already exists.');
    expect(JSON.parse(storage.data.get(DRAFT_KEY) ?? '{}')).toMatchObject({
      company: 'Acme Gaming Ltd',
    });
  });

  it('saves the draft back when the request fails', async () => {
    const storage = memoryStorage();
    const message = await createFromDraft(
      storage,
      filled(),
      () => Promise.reject(new Error('network')),
      NOW,
    );
    expect(message).toBe(copy.CREATE_FAILED);
    expect(storage.data.has(DRAFT_KEY)).toBe(true);
  });
});

describe('forbidden claims', () => {
  it('each pattern catches its phrase in any case, and only as a word', () => {
    expect(FORBIDDEN_CLAIMS).toHaveLength(12);
    for (const phrase of [
      'Daily',
      'every DAY',
      'Overnight',
      'tonight',
      'Every night',
      'within an hour',
      'in minutes',
      'Minutes',
      'HOURS',
      'Real-time',
      'instantly',
      'automatically every',
    ])
      expect(forbiddenClaimsIn(`We read it ${phrase}.`)).not.toEqual([]);
    expect(forbiddenClaimsIn('Your promotions, read on request.')).toEqual([]);
    expect(forbiddenClaimsIn('hourslong')).toEqual([]);
  });

  it('no step shows any of them', () => {
    const draft = filled();
    const pages = [
      <StepProfile key={1} draft={emptyDraft(NOW)} update={noop} showErrors />,
      <StepProfile key={2} draft={draft} update={noop} />,
      <StepSetup key={3} draft={draft} update={noop} />,
      <StepCompetitors key={4} draft={draft} update={noop} limit={3} statuses={{}} />,
      <StepExtension key={5} extension="missing" />,
      <StepExtension key={6} extension="not_chrome" />,
      <StepExtension key={7} extension="connected" />,
      <StepReview
        key={8}
        draft={draft}
        limit={3}
        extension="missing"
        pending={false}
        onCreate={noop}
      />,
    ];
    for (const page of pages)
      expect(forbiddenClaimsIn(text(renderToStaticMarkup(page)))).toEqual([]);
    const strings = Object.values(copy).flatMap((v) =>
      typeof v === 'string' ? [v] : Array.isArray(v) ? v.filter((s) => typeof s === 'string') : [],
    );
    for (const s of strings) expect(forbiddenClaimsIn(s)).toEqual([]);
  });
});

describe('create screen lines', () => {
  it('lists only the work this draft gives the create action', () => {
    expect(createLines(filled())).toEqual([
      'Saving your company profile',
      'Saving your sources',
      'Adding 2 competitors',
      'Preparing your first scan',
    ]);
    expect(
      createLines(filled({ hasWebsite: false, files: [], competitors: [comp('leovegas.com')] })),
    ).toEqual(['Saving your company profile', 'Adding 1 competitor', 'Preparing your first scan']);
    expect(
      createLines(filled({ hasWebsite: true, promotionsUrl: ' ', files: [], competitors: [] })),
    ).toEqual(['Saving your company profile', 'Preparing your first scan']);
  });
});

describe('extension step', () => {
  it('offers to copy chrome://extensions, since a page cannot open it', () => {
    const html = renderToStaticMarkup(<StepExtension extension="missing" />);
    expect(html).toContain(copy.COPY_ADDRESS);
    expect(html).not.toMatch(/href="chrome:/);
  });
});

describe('required competitor', () => {
  it('keeps the operator on step 3 until one competitor is added', () => {
    const none = filled({ competitors: [] });
    expect(startStep(4, none)).toBe(3);
    expect(startStep(5, none)).toBe(3);
    expect(startStep(2, none)).toBe(2);
    expect(startStep(5, filled())).toBe(5);
  });
});

describe('changing an answer from Review', () => {
  it('keeps review=1 on the address and sends Continue back to Review', () => {
    expect(stepPath(2, true)).toBe('/onboarding?step=2&review=1');
    expect(stepPath(5, true)).toBe('/onboarding?step=5');
    expect(stepPath(2, false)).toBe('/onboarding?step=2');
    expect(nextStep(1, true)).toBe(5);
    expect(nextStep(1, false)).toBe(2);
  });

  it('returns to Review from any step once Review was reached', () => {
    expect(returnsToReview(filled({ reached: 5 }), false)).toBe(true);
    expect(returnsToReview(filled({ reached: 4 }), false)).toBe(false);
    expect(returnsToReview(filled({ reached: 4 }), true)).toBe(true);
  });
});

describe('stepper', () => {
  it('opens any step up to the furthest one reached, and no further', () => {
    const d = filled({ reached: 4 });
    expect(canOpenStep(1, 2, d)).toBe(true);
    expect(canOpenStep(4, 2, d)).toBe(true);
    expect(canOpenStep(5, 2, d)).toBe(false);
    expect(canOpenStep(2, 2, d)).toBe(false);
    expect(canOpenStep(3, 3, filled())).toBe(false);
  });

  it('shows each step from its answers, and a skipped step never as done', () => {
    const d = filled({ reached: 5 });
    const states = (draft: typeof d, ext: 'connected' | 'missing') =>
      ([1, 2, 3, 4, 5] as const).map((t) => stepState(t, 1, draft, ext));
    expect(states(d, 'connected')).toEqual(['current', 'done', 'done', 'done', 'todo']);
    expect(states(d, 'missing')[3]).toBe('skipped');
    const nothingOnStep2 = filled({ reached: 5, hasWebsite: undefined, files: [] });
    delete (nothingOnStep2 as { promotionsUrl?: string }).promotionsUrl;
    expect(states(nothingOnStep2, 'connected')[1]).toBe('skipped');
    // Not reached yet: todo, whatever the answers.
    expect(states(filled({ reached: 2 }), 'connected')).toEqual([
      'current',
      'done',
      'todo',
      'todo',
      'todo',
    ]);
  });

  it('never lets a step past an invalid promotions page', () => {
    const bad = filled({ hasWebsite: true, promotionsUrl: 'not a url' });
    expect(startStep(5, bad)).toBe(2);
    expect(startStep(3, bad)).toBe(2);
    expect(startStep(2, bad)).toBe(2);
  });
});

describe('stepper look', () => {
  it('draws the current step number white on the strong teal, readable (AA)', async () => {
    const { Stepper } = await import('./stepper.tsx');
    const html = renderToStaticMarkup(
      <Stepper
        step={3}
        states={['done', 'skipped', 'current', 'todo', 'todo']}
        canOpen={() => false}
        onOpen={() => undefined}
      />,
    );
    const current =
      /<span[^>]*aria-hidden="true"[^>]*class="[^"]*text-on-accent[^"]*"/.exec(html)?.[0] ?? '';
    expect(current).toMatch(/bg-accent-strong/);
    expect(current).not.toMatch(/bg-accent\s|bg-accent"/);
  });
});

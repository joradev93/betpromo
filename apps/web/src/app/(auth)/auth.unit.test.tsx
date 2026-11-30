import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CLOSED_MESSAGE } from './copy.ts';
import { SignInForm } from './sign-in-form.tsx';
import { SignUpForm } from './sign-up-form.tsx';

const visibleText = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('sign-up screen', () => {
  const open = renderToStaticMarkup(<SignUpForm closed={false} />);
  const closed = renderToStaticMarkup(<SignUpForm closed />);

  it('asks for email, password and confirmation, and links to log in', () => {
    expect(open).toContain('Create your account');
    expect(open).toContain('Work email recommended.');
    expect(open).toContain('Create account');
    expect(open).toContain('type="email"');
    expect(open.match(/type="password"/g)).toHaveLength(2);
    expect(open).toMatch(/<a[^>]*href="\/sign-in"/);
    expect(visibleText(open)).toContain('Already have an account? Log in');
  });

  it('shows the closed message and no form once an account exists', () => {
    expect(visibleText(closed)).toContain(CLOSED_MESSAGE);
    expect(CLOSED_MESSAGE).toBe('This installation already has an account.');
    expect(closed).not.toContain('type="password"');
    expect(closed).not.toContain('<form');
    expect(closed).toMatch(/<a[^>]*href="\/sign-in"/);
  });
});

describe('sign-in screen', () => {
  const html = renderToStaticMarkup(<SignInForm />);

  it('has email, password and a Log in button', () => {
    expect(html).toContain('type="email"');
    expect(html.match(/type="password"/g)).toHaveLength(1);
    expect(visibleText(html)).toContain('Log in');
  });

  it('has no password-reset link', () => {
    expect(visibleText(html).toLowerCase()).not.toContain('forgot');
  });
});

describe('both screens', () => {
  it('offer no SSO or social sign-in', () => {
    for (const html of [
      renderToStaticMarkup(<SignUpForm closed={false} />),
      renderToStaticMarkup(<SignInForm />),
    ]) {
      const text = visibleText(html).toLowerCase();
      for (const word of ['sso', 'google', 'continue with']) expect(text).not.toContain(word);
    }
  });
});

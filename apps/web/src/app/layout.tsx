import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { FONT_VARIABLES } from '@/fonts.ts';
import '@/styles/globals.css';

export const metadata: Metadata = { title: 'BetPromoAI' };

export default function RootLayout({ children }: { readonly children: ReactNode }) {
  return (
    <html lang="en" className={FONT_VARIABLES}>
      <body>{children}</body>
    </html>
  );
}

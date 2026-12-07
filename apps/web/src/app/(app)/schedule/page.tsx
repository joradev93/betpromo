import type { Metadata } from 'next';
import { ComingSoonPage } from '@/components/honesty/coming-soon-page.tsx';
import { SCHEDULE_POINTS, SCHEDULE_SUB, SCHEDULE_SUMMARY, SCHEDULE_TITLE } from './copy.ts';

export const metadata: Metadata = { title: 'Schedule — BetPromoAI' };

/** Scheduled scans and alerts: not available yet, so the page says what it will do. */
export default function SchedulePage() {
  return (
    <ComingSoonPage
      title={SCHEDULE_TITLE}
      sub={SCHEDULE_SUB}
      summary={SCHEDULE_SUMMARY}
      points={SCHEDULE_POINTS}
    />
  );
}

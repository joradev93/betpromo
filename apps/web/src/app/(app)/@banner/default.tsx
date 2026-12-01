import Link from 'next/link';
import { isBannerDismissed } from '@/components/shell/banner-state.ts';
import { SubHeaderBanner } from '@/components/shell/sub-header-banner.tsx';
import { buttonVariants } from '@/components/ui/button.tsx';
import { loadRescanNotice } from '@/data/settings.ts';
import { dbPool } from '@/lib/db.ts';
import { RESCAN_ALL, rescanLine } from '../settings/copy.ts';

/**
 * The app-wide banner (design brief §6 sub-header banner slot): the re-scan warning after a
 * product was added in settings (spec stage 02, decision 24). It names the added products and
 * returns, after a dismissal, in the next browser session, until a scan created after the change
 * has finished. "Re-scan all" opens the scan's start dialog on /scan, where the browser learns the
 * sites. A dismissed banner is not sent at all.
 */
export default async function AppBanner() {
  const client = await dbPool().connect();
  let notice;
  try {
    notice = await loadRescanNotice(client);
  } finally {
    client.release();
  }
  if (notice === undefined) return null;
  const dismissed = await isBannerDismissed(notice.id);
  if (dismissed) return null;
  return (
    <SubHeaderBanner
      id={notice.id}
      tone="warning"
      initiallyDismissed={dismissed}
      action={
        <Link
          href="/scan?start=1"
          data-testid="rescan-all"
          className={buttonVariants({ variant: 'secondary', size: 'xs' })}
        >
          {RESCAN_ALL}
        </Link>
      }
    >
      {rescanLine(notice.products)}
    </SubHeaderBanner>
  );
}

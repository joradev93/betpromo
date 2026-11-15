import { isBannerDismissed } from '@/components/shell/banner-state.ts';
import { SubHeaderBanner } from '@/components/shell/sub-header-banner.tsx';
import { Button } from '@/components/ui/button.tsx';

const ID = 'primitives-demo';

/**
 * The review route shows the banner in its real slot, with the spec's stage 02 copy. A dismissed
 * banner is not sent at all — not even as data for the client.
 */
export default async function PrimitivesBanner() {
  const dismissed = await isBannerDismissed(ID);
  if (dismissed) return null;
  return (
    <SubHeaderBanner
      id={ID}
      tone="warning"
      initiallyDismissed={dismissed}
      action={
        <Button variant="secondary" size="xs">
          Re-scan all
        </Button>
      }
    >
      You added Casino. Your competitors haven&apos;t been read for casino promotions yet —
      comparisons will be incomplete until they are.
    </SubHeaderBanner>
  );
}

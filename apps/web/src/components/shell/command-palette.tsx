'use client';

import { useRouter } from 'next/navigation';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command.tsx';
import { SoonBadge } from '@/components/honesty/soon-badge.tsx';
import { NAV_ITEMS } from './nav.ts';

/** The ⌘K command palette (design brief §6, §9): navigation only for now (plan ruling R6). */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Command palette"
      description="Go to a section"
    >
      <CommandInput placeholder="Go to…" />
      <CommandList>
        <CommandEmpty>No matching section.</CommandEmpty>
        <CommandGroup heading="Go to">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <CommandItem
                key={item.href}
                value={item.label}
                disabled={item.soon === true}
                onSelect={() => {
                  if (item.soon) return;
                  onOpenChange(false);
                  router.push(item.href);
                }}
              >
                {item.soon ? (
                  <SoonBadge>
                    <Icon aria-hidden="true" />
                    {item.label}
                  </SoonBadge>
                ) : (
                  <>
                    <Icon aria-hidden="true" />
                    {item.label}
                  </>
                )}
              </CommandItem>
            );
          })}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

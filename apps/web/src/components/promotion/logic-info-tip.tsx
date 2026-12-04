/** The info tooltip of a logic field (owner request, 2026-12-03); nothing for a field without one. */
import { InfoTip } from '@/components/ui/info-tip.tsx';
import { LOGIC_INFO } from './logic-info.ts';

export function LogicInfoTip({ field, label }: { readonly field: string; readonly label: string }) {
  const text = LOGIC_INFO[field];
  return text === undefined ? null : <InfoTip label={label} text={text} />;
}

/**
 * A value that depends on history (design brief §7a "Em-dash rule", decision 37). When there is
 * no history to compare against it renders an em-dash in --text-tertiary with a small caption
 * saying why — never a zero: a zero claims nothing changed, a dash says there is nothing to
 * compare. The prop type makes the caller say which case it is; a bare number does not compile.
 */
export type HistoricNumber =
  | { readonly kind: 'value'; readonly value: number }
  | { readonly kind: 'none'; readonly reason: string };

export function HistoricValue({
  value,
  format = String,
}: {
  readonly value: HistoricNumber;
  readonly format?: (n: number) => string;
}) {
  if (value.kind === 'none') {
    return (
      <span data-honesty="historic-value" className="inline-flex flex-col items-start">
        <span className="text-tertiary">—</span>
        <span className="text-[10px] leading-3 text-tertiary">{value.reason}</span>
      </span>
    );
  }
  return (
    <span data-honesty="historic-value" className="font-mono tabular-nums">
      {format(value.value)}
    </span>
  );
}

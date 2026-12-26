/** The words of the export preview (board HoldingsExport), worked out from the builder's counts. Pure, so they are tested. */

export interface LeftOutRow {
  readonly label: string;
  readonly reason: string;
  readonly count: number;
}

const LABELS: Readonly<Record<string, string>> = { deposit: 'Deposits, bonds', bond: 'Deposits, bonds', retirement: 'PPF, EPF, NPS', gold: 'Physical gold', other: 'Other' };

export function leftOutRows(leftOut: readonly { readonly kind: string; readonly reason: string }[]): readonly LeftOutRow[] {
  const rows = new Map<string, LeftOutRow>();
  for (const entry of leftOut) {
    // A market holding is left out only for its currency, a gold ETF or fund among them.
    const label = entry.reason === 'Not a market investment' ? (LABELS[entry.kind] ?? 'Other') : 'In another currency';
    const found = rows.get(label);
    rows.set(label, { label, reason: entry.reason, count: (found?.count ?? 0) + 1 });
  }
  return [...rows.values()];
}

export function privateSentence(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? '1 of these is private. It is yours, so it goes in your file. Nobody else’s holdings do.'
    : `${String(count)} of these are private. They are yours, so they go in your file. Nobody else’s holdings do.`;
}

export function goldWords(count: number): string | null {
  if (count === 0) return null;
  return count === 1 ? 'One of them is gold' : `${String(count)} of them are gold`;
}

export function incompleteReason(reason: string): string {
  return reason.charAt(0).toLowerCase() + reason.slice(1);
}

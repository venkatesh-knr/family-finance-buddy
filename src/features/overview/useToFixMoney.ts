import { useEffect, useState } from 'react';
import { listAccounts, listBalances } from '../../repo/accounts.ts';
import { listClosesWithoutCard } from '../../repo/closeWithoutCard.ts';
import { listSpendStatements } from '../../repo/spendStatements.ts';
import type { IsoDate } from '../../lib/dates.ts';
import { monthToClose } from '../money/closeMonth.ts';
import { toFixMoney } from './toFixMoney.ts';

type Facts = ReturnType<typeof toFixMoney>;
const NONE: Facts = { unclosedMonths: [], cardsMissingStatement: [] };

/**
 * The month and card facts To fix is made of, read on their own so that Overview's figures do not wait for them. `failed` is a read that failed: the list is
 * then unknown in these two kinds, and says so rather than reading as nothing to fix.
 */
export function useToFixMoney(householdId: string | null, role: string | null, canRecord: boolean, today: IsoDate): { facts: Facts; loading: boolean; failed: boolean } {
  const month = monthToClose(today);
  const key = householdId === null || !canRecord ? null : `${householdId}|${today}`;
  const [read, setRead] = useState<{ key: string; facts: Facts; failed: boolean } | null>(null);

  useEffect(() => {
    if (key === null || householdId === null) return undefined;
    let live = true;
    const mayState = role === 'owner' || role === 'partner';
    Promise.all([listAccounts(householdId, { includeArchived: true }), listBalances(householdId), listClosesWithoutCard(householdId)])
      .then(async ([accounts, balances, closedWithout]) => {
        // Asked only of a household with no account in use: a statement of what the month cost is what closes it.
        const stated = mayState && !accounts.some((account) => !account.isArchived) ? await listSpendStatements(householdId, [month]) : [];
        const facts = toFixMoney({ today, canRecord, mayState, accounts, balances, closedWithout, stated: stated.map((statement) => statement.amount.currency) });
        if (live) setRead({ key, facts, failed: false });
      })
      .catch(() => {
        if (live) setRead({ key, facts: NONE, failed: true });
      });
    return () => {
      live = false;
    };
  }, [key, householdId, role, canRecord, today, month]);

  const current = read !== null && read.key === key ? read : null;
  return { facts: current?.facts ?? NONE, loading: key !== null && current === null, failed: current?.failed ?? false };
}

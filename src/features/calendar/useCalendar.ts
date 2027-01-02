/**
 * What the Calendar reads: the dated records of a household, each through the repository and each on its own.
 *
 * A source that could not be read is said, by name, and is not read as one that has nothing dated: a calendar missing a policy's renewal
 * because the policies did not load is the failure it exists to prevent (docs/design/calendar.md section 7). The others still show.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CalendarSources } from '../../domain/calendar.ts';
import { istCalendarDate, type IsoDate } from '../../lib/dates.ts';
import { listAccounts } from '../../repo/accounts.ts';
import { listCardDues } from '../../repo/cardDues.ts';
import { listFixedIncome } from '../../repo/fixedIncome.ts';
import { listHoldings } from '../../repo/holdings.ts';
import { listIncomeRules } from '../../repo/incomeRules.ts';
import { listPlan } from '../../repo/planning.ts';
import { listRules } from '../../repo/recurring.ts';
import { listPpfAccounts } from '../../repo/retirement.ts';
import type { Account, CardPaymentDue, FixedIncomeListing, Holding, IncomeRule, InsurancePolicy, Liability, Member, PpfAccount, RecurringRule } from '../../repo/types.ts';
import { paidOutHoldings } from '../holdings/fixedIncomeRows.ts';
import { calendarSources } from './calendarSources.ts';

export interface CalendarData {
  /** Today in IST, read once at the edge. */
  readonly today: IsoDate;
  readonly loading: boolean;
  /** Who is looking, and the members there are, for the Mine and Household switch. Null until a read that carries them has answered. */
  readonly viewerMemberId: string | null;
  readonly members: readonly Member[];
  /** The household's own currency, for the totals of the next seven days. */
  readonly baseCurrency: string;
  readonly sources: CalendarSources;
  /** Holdings that are bonds, so a maturity wears the bond's tile and not the deposit's. */
  readonly bondIds: ReadonlySet<string>;
  /** Holdings that are retirement schemes (a PPF), so a maturity wears the retirement tile. */
  readonly retirementIds: ReadonlySet<string>;
  /** The kinds of record that could not be read, in words: "policies", "deposits and bonds". */
  readonly unread: readonly string[];
  readonly reload: () => void;
}

/** Every kind of record the calendar reads, in words. */
export const ALL_SOURCES: readonly string[] = ['deposits and bonds', 'policies', 'recurring payments', 'money you expect', 'card payments', 'loans', 'PPF accounts'];

const EMPTY: CalendarSources = { fixedIncome: [], policies: [], expenseRules: [], incomeRules: [], cardDues: [], loans: [], schemes: [] };

export function useCalendar(householdId: string | null): CalendarData {
  const [today] = useState(() => istCalendarDate(new Date()));
  const [loading, setLoading] = useState(true);
  const [holdings, setHoldings] = useState<readonly Holding[]>([]);
  const [members, setMembers] = useState<readonly Member[]>([]);
  const [baseCurrency, setBaseCurrency] = useState('INR');
  const [viewerMemberId, setViewerMemberId] = useState<string | null>(null);
  const [fixedIncome, setFixedIncome] = useState<FixedIncomeListing>({ terms: [], renewals: [] });
  const [policies, setPolicies] = useState<readonly InsurancePolicy[]>([]);
  const [expenseRules, setExpenseRules] = useState<readonly RecurringRule[]>([]);
  const [incomeRules, setIncomeRules] = useState<readonly IncomeRule[]>([]);
  const [accounts, setAccounts] = useState<readonly Account[]>([]);
  const [cardDues, setCardDues] = useState<readonly CardPaymentDue[]>([]);
  const [liabilities, setLiabilities] = useState<readonly Liability[]>([]);
  const [ppfAccounts, setPpfAccounts] = useState<readonly PpfAccount[]>([]);
  const [unread, setUnread] = useState<readonly string[]>([]);
  const [viewerKnown, setViewerKnown] = useState(false);
  // A read that answers after a newer one was asked for is not shown: the household may have changed in between.
  const asked = useRef(0);

  const load = useCallback(async () => {
    if (householdId === null) return;
    const turn = ++asked.current;
    const fy = Number(today.slice(0, 4));
    const [holdingsRead, termsRead, planRead, rulesRead, incomeRead, accountsRead, duesRead, ppfRead] = await Promise.allSettled([
      listHoldings({ householdId }),
      listFixedIncome(householdId),
      listPlan({ householdId, fy }),
      listRules(householdId),
      listIncomeRules(householdId),
      listAccounts(householdId),
      listCardDues(householdId),
      listPpfAccounts(householdId),
    ]);
    if (turn !== asked.current) return;

    const missed: string[] = [];
    if (holdingsRead.status === 'fulfilled') {
      setHoldings(holdingsRead.value.holdings);
      setMembers(holdingsRead.value.members);
      setViewerMemberId(holdingsRead.value.viewer.memberId);
    } else {
      setHoldings([]);
      missed.push('deposits and bonds');
    }
    // The household's own currency comes from whichever of the two reads that carry it answered.
    const carries = holdingsRead.status === 'fulfilled' ? holdingsRead.value : planRead.status === 'fulfilled' ? planRead.value : null;
    if (carries !== null) setBaseCurrency(carries.household.baseCurrency);
    if (termsRead.status === 'fulfilled') setFixedIncome(termsRead.value);
    else {
      setFixedIncome({ terms: [], renewals: [] });
      if (!missed.includes('deposits and bonds')) missed.push('deposits and bonds');
    }
    if (planRead.status === 'fulfilled') {
      setPolicies(planRead.value.policies);
      setLiabilities(planRead.value.liabilities);
      // The plan carries the viewer too; the holdings read is the one preferred, and this is what there is when it failed.
      setViewerMemberId((was) => was ?? planRead.value.viewer.memberId);
      setMembers((was) => (was.length > 0 ? was : planRead.value.members));
    } else {
      setPolicies([]);
      setLiabilities([]);
      missed.push('policies', 'loans');
    }
    if (rulesRead.status === 'fulfilled') setExpenseRules(rulesRead.value);
    else {
      setExpenseRules([]);
      missed.push('recurring payments');
    }
    if (incomeRead.status === 'fulfilled') setIncomeRules(incomeRead.value);
    else {
      setIncomeRules([]);
      missed.push('money you expect');
    }
    // A card's due needs the card that names it as well as the due: with either unread, none is shown and the card payments are said to be unread.
    if (accountsRead.status === 'fulfilled' && duesRead.status === 'fulfilled') {
      setAccounts(accountsRead.value);
      setCardDues(duesRead.value);
    } else {
      setAccounts([]);
      setCardDues([]);
      missed.push('card payments');
    }
    if (ppfRead.status === 'fulfilled') setPpfAccounts(ppfRead.value);
    else {
      setPpfAccounts([]);
      missed.push('PPF accounts');
    }
    // Who is looking comes from the holdings read or the plan read. With neither there is no telling whose a personal record is, so nothing is
    // shown as read, and every source is said to be unread rather than some dropped without a word.
    const viewerKnown = holdingsRead.status === 'fulfilled' || planRead.status === 'fulfilled';
    setUnread(viewerKnown ? missed : ALL_SOURCES);
    setViewerKnown(viewerKnown);
    setLoading(false);
  }, [householdId, today]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  const sources = useMemo<CalendarSources>(() => {
    if (loading || !viewerKnown) return EMPTY;
    const paidOut = paidOutHoldings(fixedIncome.terms, fixedIncome.renewals, today);
    return calendarSources({ holdings, fixedIncome, paidOut, policies, expenseRules, incomeRules, accounts, cardDues, liabilities, ppfAccounts });
  }, [loading, viewerKnown, holdings, fixedIncome, policies, expenseRules, incomeRules, accounts, cardDues, liabilities, ppfAccounts, today]);

  const bondIds = useMemo(() => new Set(fixedIncome.terms.filter((terms) => terms.kind === 'bond').map((terms) => terms.holdingId)), [fixedIncome]);

  const retirementIds = useMemo(() => new Set(sources.schemes.map((scheme) => scheme.id)), [sources]);

  return { today, loading, viewerMemberId, members, baseCurrency, sources, bondIds, retirementIds, unread, reload: () => void load() };
}

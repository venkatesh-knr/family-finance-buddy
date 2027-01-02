/**
 * Search and filters over the ledger (the MoneySearch board), in the place of the Recent list while it is open.
 *
 * Spending is read for the period asked for, so a search reaches past the recent entries the list holds; money in and moves are the ones the
 * screen has already read. Row-level security decided what all of them are, so nothing private to somebody else can match.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { formatIsoDate } from '../../lib/dates.ts';
import { formatMoney, type Money } from '../../lib/money.ts';
import { listExpensesBetween } from '../../repo/expenses.ts';
import type { Expense, ExpenseListing } from '../../repo/types.ts';
import { Field, Problem } from '../../ui/primitives.tsx';
import { Select } from '../../ui/Select.tsx';
import { ShowMore, useReveal } from '../../ui/ShowMore.tsx';
import { DirectionTile, PrivateLock, type LedgerMoney } from '../expenses/RecentList.tsx';
import { titleOf } from './accountRows.ts';
import { creditLine, spendingWord, transferLine } from './ledgerLines.ts';
import { KINDS, PERIODS, periodRange, searchLedger, type Kind, type Period, type SearchRow } from './search.ts';

export function SearchPanel({
  listing,
  today,
  privacy,
  money,
  onEdit,
  onClose,
}: {
  listing: ExpenseListing;
  today: string;
  privacy: boolean;
  money?: LedgerMoney;
  /** Null for a viewer, who may read every entry and correct none. */
  onEdit: ((expense: Expense) => void) | null;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('three');
  const [kind, setKind] = useState<Kind>('all');
  const [accountId, setAccountId] = useState('');
  const [memberId, setMemberId] = useState('');
  const { from, to } = periodRange(period, today);

  // What was read, and for which period: a period just chosen is "Reading", never the last period's entries under its name.
  const [read, setRead] = useState<{ period: string; expenses: readonly Expense[] | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    listExpensesBetween({ householdId: listing.household.id, from, to, members: listing.members })
      .then((expenses) => {
        if (live) setRead({ period: `${from} ${to}`, expenses });
      })
      .catch(() => {
        if (live) setRead({ period: `${from} ${to}`, expenses: null });
      });
    return () => {
      live = false;
    };
    // `listing.expenses` changes when an entry is added, corrected or voided, here or on another device.
  }, [listing.household.id, listing.members, listing.expenses, from, to, attempt]);

  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    box.current?.querySelector('input')?.focus();
  }, []);

  const current = read !== null && read.period === `${from} ${to}` ? read : null;
  const accounts = money?.accounts ?? [];
  const several = listing.members.filter((member) => !member.isArchived).length > 1;
  const result = useMemo(
    () =>
      searchLedger(
        { expenses: current?.expenses ?? [], credits: money?.credits ?? [], transfers: money?.transfers ?? [], categories: listing.categories, accounts: money?.accounts ?? [], members: listing.members },
        { query, kind, accountId, memberId, from, to },
      ),
    [current, money, listing.categories, listing.members, query, kind, accountId, memberId, from, to],
  );
  const { shown, hidden, more } = useReveal(result.rows.length);

  const asksSpending = kind === 'all' || kind === 'spent';
  const asksMoney = money !== undefined && (kind === 'all' || kind === 'in' || kind === 'moved');
  const spendingFailed = asksSpending && current !== null && current.expenses === null;
  const moneyFailed = asksMoney && money.status === 'failed';
  const reading = (asksSpending && current === null) || (asksMoney && money.status === 'loading');
  // Nothing asked for could be read: then there is no count, since none would be a statement that there is nothing.
  const nothingRead = (!asksSpending || spendingFailed) && (!asksMoney || moneyFailed);
  const figures = (amounts: readonly Money[]) => amounts.map((amount) => formatMoney(amount, { privacy })).join(' + ');
  const totals: readonly (readonly [string, readonly Money[]])[] = [
    ['Spent', result.totals.spent],
    ['Came in', result.totals.came],
    ['Refunded', result.totals.refunded],
    ['Moved', result.totals.moved],
  ];
  const count = result.rows.length;

  return (
    <section className="card" aria-label="Search entries" ref={box}>
      <header className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="card-title font-sans">Search</h2>
        <button type="button" className="disclosure" onClick={onClose}>
          Close search
        </button>
      </header>

      <Field label="Payee, note or category" type="search" value={query} onChange={(event) => setQuery(event.target.value)} />

      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        <Select label="Period" className="flex flex-col gap-1.5" value={period} onChange={(event) => setPeriod(event.target.value as Period)}>
          {PERIODS.map((each) => (
            <option key={each.id} value={each.id}>
              {each.label}
            </option>
          ))}
        </Select>
        {money !== undefined && (
          <Select label="Kind" className="flex flex-col gap-1.5" value={kind} onChange={(event) => setKind(event.target.value as Kind)}>
            {KINDS.map((each) => (
              <option key={each.id} value={each.id}>
                {each.label}
              </option>
            ))}
          </Select>
        )}
        {accounts.length > 0 && (
          <Select label="Account" className="flex flex-col gap-1.5" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            <option value="">Any account</option>
            {accounts.map((account) => (
              <option key={account.id} value={account.id}>
                {account.name}
              </option>
            ))}
          </Select>
        )}
        {several && (
          <Select label="Who" className="flex flex-col gap-1.5" value={memberId} onChange={(event) => setMemberId(event.target.value)}>
            <option value="">Anyone</option>
            {listing.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.displayName}
              </option>
            ))}
          </Select>
        )}
      </div>

      {accountId !== '' && <p className="note mt-2">Entries that name no account are not listed.</p>}
      {memberId !== '' && kind !== 'spent' && kind !== 'in' && <p className="note mt-2">A move between accounts is not one member’s, so none is listed.</p>}
      {moneyFailed && (
        <div className="mt-2">
          <Problem>Money in and moves could not be read, so they are not searched.</Problem>
          <button type="button" className="disclosure" onClick={money.onRetry}>
            Try again
          </button>
        </div>
      )}
      {spendingFailed && (
        <div className="mt-2">
          <Problem>Spending could not be read, so it is not searched.</Problem>
          <button
            type="button"
            className="disclosure"
            onClick={() => {
              setRead(null);
              setAttempt((was) => was + 1);
            }}
          >
            Try again
          </button>
        </div>
      )}

      {reading ? (
        <p className="note mt-3">Reading…</p>
      ) : nothingRead ? null : (
        <>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-3" role="status" aria-label="Results">
            <span className="note">{count === 1 ? '1 entry' : `${String(count)} entries`}</span>
            <span className="flex flex-wrap justify-end gap-x-3">
              {totals
                .filter(([, amounts]) => amounts.length > 0)
                .map(([word, amounts]) => (
                  <span key={word} className="tabular-nums">
                    <span className="note">{word}</span> <strong>{figures(amounts)}</strong>
                  </span>
                ))}
            </span>
          </div>
          {several && (
            <p className="note mt-1">Entries another member keeps private are neither listed nor counted here.</p>
          )}
          {count === 0 ? (
            <p className="note mt-2">Nothing matches in this period.</p>
          ) : (
            <ul className="recent-rows">
              {result.rows.slice(0, shown).map((row) => (
                <Result key={keyOf(row)} row={row} listing={listing} privacy={privacy} onEdit={onEdit} {...(money === undefined ? {} : { money })} />
              ))}
            </ul>
          )}
          <ShowMore hidden={hidden} onMore={more} noun="entries" />
        </>
      )}
    </section>
  );
}

const keyOf = (row: SearchRow): string => (row.kind === 'spending' ? `e-${row.expense.id}` : row.kind === 'credit' ? `c-${row.credit.id}` : `t-${row.transfer.id}`);

/** One result: a name, the date and what it is, and the amount with what it does to the month. A button where the caller may change it. */
function Result({
  row,
  listing,
  privacy,
  money,
  onEdit,
}: {
  row: SearchRow;
  listing: ExpenseListing;
  privacy: boolean;
  money?: LedgerMoney;
  onEdit: ((expense: Expense) => void) | null;
}) {
  let title: string;
  let sub: string;
  let amount: string;
  let word: string;
  let open: (() => void) | null = null;
  let direction: 'in' | 'out' | 'move' = 'out';
  let isPrivate = row.kind === 'spending' && row.expense.visibility === 'personal';

  if (row.kind === 'spending') {
    const { expense } = row;
    const category = listing.categories.find((each) => each.id === expense.categoryId)?.name ?? 'Uncategorised';
    const who = expense.member.id === listing.viewer.memberId ? 'you' : expense.member.displayName;
    const said = spendingWord(false);
    title = expense.payee ?? category;
    const account = money?.accounts.find((each) => each.id === expense.accountId);
    sub = [category, who, expense.visibility === 'personal' ? 'private' : 'shared', ...(account === undefined ? [] : [`from ${titleOf(account)}`])].join(' · ');
    amount = `${said.sign}${formatMoney(expense.amount, { privacy })}`;
    word = expense.capturedVia === 'import' ? `${said.word} · imported` : said.word;
    if (onEdit !== null) open = () => onEdit(expense);
  } else {
    const context = { accounts: money?.accounts ?? [], members: listing.members, viewerMemberId: listing.viewer.memberId, privacy };
    const line = row.kind === 'credit' ? creditLine(row.credit, context) : transferLine(row.transfer, context);
    ({ title, sub, amount, word } = line);
    direction = row.kind === 'credit' ? 'in' : 'move';
    isPrivate = line.private;
    if (row.kind === 'credit' && money?.onEditCredit !== undefined && money.canChangeCredit?.(row.credit) === true) {
      const { credit } = row;
      open = () => money.onEditCredit?.(credit);
    }
    if (row.kind === 'move' && money?.onVoidMove !== undefined) {
      const { transfer } = row;
      open = () => money.onVoidMove?.(transfer, line);
    }
  }

  const meta = `${formatIsoDate(row.date)} · ${sub}`;
  const name = `${title}, ${meta}, ${amount}, ${word}`;
  const Row = open === null ? 'div' : 'button';
  return (
    <li {...(open === null ? { 'aria-label': name } : {})}>
      <Row className="recent-row" style={{ flexWrap: 'wrap' }} {...(open === null ? {} : { type: 'button' as const, 'aria-label': `Open ${name}`, onClick: open })}>
        <DirectionTile direction={direction} />
        <span className="recent-main" style={{ flex: '1 1 6rem' }}>
          <span className="recent-payee">{title}</span>
          {isPrivate && <PrivateLock />}
          <span className="recent-meta" style={{ flexBasis: '100%' }}>
            {meta}
          </span>
        </span>
        <span className="recent-amount tabular-nums" style={{ marginLeft: 'auto', textAlign: 'right' }}>
          {amount}
          <span className="note block" style={{ fontWeight: 400 }}>
            {word}
          </span>
        </span>
      </Row>
    </li>
  );
}

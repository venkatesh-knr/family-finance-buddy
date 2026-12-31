import { describe, expect, it } from 'vitest';
import type { Account, AccountBalance } from '../../repo/types.ts';
import { money } from '../../lib/money.ts';
import { toFixMoney, type ToFixMoneyInput } from './toFixMoney.ts';

const account = (id: string, type: Account['type'], name: string, over: Partial<Account> = {}): Account => ({
  id,
  householdId: 'h-1',
  memberId: 'm-1',
  name,
  institution: null,
  type,
  currency: 'INR',
  last4: null,
  isForeign: false,
  openedOn: null,
  isArchived: false,
  ...over,
});

const balance = (accountId: string, asAt: string, source: AccountBalance['source'] = 'typed'): AccountBalance => ({
  id: `b-${accountId}-${asAt}`,
  householdId: 'h-1',
  accountId,
  asAt,
  balance: money(100_000n, 'INR'),
  source,
  note: null,
});

const bank = account('bank', 'savings', 'Sample Bank');
const card = account('card', 'card', 'Sample card', { cycleEnds: 'statement' });

const ask = (over: Partial<ToFixMoneyInput> = {}) =>
  toFixMoney({ today: '2026-12-05', canRecord: true, mayState: true, accounts: [bank], balances: [], closedWithout: [], stated: [], ...over });

describe('what To fix says of the month and its cards', () => {
  it('lists the month before this one while an account in use has no closing balance', () => {
    expect(ask().unclosedMonths).toEqual([{ month: '2026-11', name: 'November', fromBalances: true, stated: false }]);
  });

  it('lists nothing once every account is read on the last day', () => {
    expect(ask({ balances: [balance('bank', '2026-11-30')] })).toMatchObject({ unclosedMonths: [], cardsMissingStatement: [] });
  });

  it('names a card whose statement dated in the month is not in', () => {
    expect(ask({ accounts: [bank, card], balances: [balance('bank', '2026-11-30')] })).toMatchObject({
      unclosedMonths: [{ month: '2026-11', name: 'November' }],
      cardsMissingStatement: [{ accountId: 'card', title: 'Sample card', month: '2026-11', monthName: 'November', mayCloseWithout: true }],
    });
  });

  it('asks no more for a card that was left out of the month', () => {
    const facts = ask({ accounts: [bank, card], balances: [balance('bank', '2026-11-30')], closedWithout: [{ accountId: 'card', month: '2026-11' }] });
    expect(facts).toMatchObject({ unclosedMonths: [], cardsMissingStatement: [] });
  });

  it('lists nothing for somebody who cannot record', () => {
    expect(ask({ canRecord: false, accounts: [bank, card] })).toMatchObject({ unclosedMonths: [], cardsMissingStatement: [] });
  });

  it('lists a month nobody has said the cost of, for a household with no account', () => {
    expect(ask({ accounts: [] }).unclosedMonths).toEqual([{ month: '2026-11', name: 'November', fromBalances: false, stated: false }]);
  });

  it('offers a contributor no close while a card is waiting, and does not say the month can close without it', () => {
    const facts = ask({ mayState: false, accounts: [bank, card] });
    expect(facts.unclosedMonths).toEqual([]);
    expect(facts.cardsMissingStatement).toMatchObject([{ accountId: 'card', mayCloseWithout: false }]);
    expect(ask({ mayState: false }).unclosedMonths).toHaveLength(1);
  });

  it('says a month that has a stated figure is stated, and still lists it for the close from balances', () => {
    expect(ask({ stated: ['INR'] }).unclosedMonths).toMatchObject([{ fromBalances: true, stated: true }]);
  });

  it('says which of the two it could look at', () => {
    expect(ask().looked).toEqual({ month: true, cards: true });
    expect(ask({ canRecord: false }).looked).toEqual({ month: false, cards: false });
    expect(ask({ accounts: [], mayState: false }).looked).toEqual({ month: false, cards: false });
    expect(ask({ accounts: [] }).looked).toEqual({ month: true, cards: false });
  });

  it('lists nothing for a household with no account once the month is stated, or for somebody who may not state it', () => {
    expect(ask({ accounts: [], stated: ['INR'] }).unclosedMonths).toEqual([]);
    expect(ask({ accounts: [], mayState: false }).unclosedMonths).toEqual([]);
  });
});

/**
 * What To fix says of the month and its cards (docs/roadmap.md slice 4.8): the month before this one while it can still be closed, and each card the close is
 * waiting for. It asks what the Money screen asks before it offers the close (`isClosed`, `cardCycles`), so the two never disagree. Pure.
 *
 * Imported lines waiting for a decision are not here: a statement import is previewed and confirmed in one go, and no line is kept waiting.
 */

import type { FixFacts } from '../../domain/toFix.ts';
import type { IsoDate } from '../../lib/dates.ts';
import type { Account, AccountBalance } from '../../repo/types.ts';
import { cardCycles, isClosed, monthToClose, monthWord, type ClosedWithout } from '../money/closeMonth.ts';
import { titleOf } from '../money/accountRows.ts';

export interface ToFixMoneyInput {
  readonly today: IsoDate;
  readonly canRecord: boolean;
  /** An owner or a partner: the one who may say what a month cost in a household with no account. */
  readonly mayState: boolean;
  readonly accounts: readonly Account[];
  readonly balances: readonly AccountBalance[];
  readonly closedWithout: ClosedWithout;
  /** The currencies the month is already stated in. */
  readonly stated: readonly string[];
}

/** `looked` is which of the two could be checked for this person, so that an empty list never claims more than that. */
export type ToFixMoneyFacts = Pick<FixFacts, 'unclosedMonths' | 'cardsMissingStatement'> & { readonly looked: { readonly month: boolean; readonly cards: boolean } };

export function toFixMoney(input: ToFixMoneyInput): ToFixMoneyFacts {
  const none = { unclosedMonths: [], cardsMissingStatement: [], looked: { month: false, cards: false } };
  if (!input.canRecord) return none;
  const month = monthToClose(input.today);
  const name = monthWord(month);
  if (!input.accounts.some((account) => !account.isArchived)) {
    if (!input.mayState) return none;
    const unsaid = input.stated.length === 0 ? [{ month, name, fromBalances: false, stated: false }] : [];
    return { unclosedMonths: unsaid, cardsMissingStatement: [], looked: { month: true, cards: false } };
  }
  const of = { month, accounts: input.accounts, balances: input.balances, closedWithout: input.closedWithout };
  const waiting = cardCycles(of).filter((cycle) => cycle.kind === 'waiting');
  // While a card is waited for, Money offers the close only to whoever may leave the card out; a contributor sees the waiting line alone.
  const closeOffered = !isClosed(of) && (input.mayState || waiting.length === 0);
  return {
    looked: { month: true, cards: true },
    unclosedMonths: closeOffered ? [{ month, name, fromBalances: true, stated: input.stated.length > 0 }] : [],
    cardsMissingStatement: waiting
      .map((cycle) => {
        const account = input.accounts.find((each) => each.id === cycle.accountId);
        return { accountId: cycle.accountId, title: account === undefined ? 'A card' : titleOf(account), month, monthName: name, mayCloseWithout: input.mayState };
      }),
  };
}

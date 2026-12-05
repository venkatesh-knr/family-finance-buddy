/**
 * Adding an EPF, an NPS or a PPF (docs/decisions.md, Retirement): the fields follow the type, because what is typed once is
 * different for each.
 *
 * An EPF is a passbook balance, typed with the day it is as at. An NPS is units and the NAV, and the value is worked out from
 * them, not typed. A PPF is where it is and the balance it is worked out from (as at a 31 March credit, or the day it opened),
 * and what it is worth now is `ppfBalance`; the box offering to record that as its first reading is the deposit's, and for the
 * same reason: a value that is a calculation is offered and ticked, a value that is a judgement is left for the person.
 */

import { Select } from '../../ui/Select.tsx';
import { Stepper } from '../../ui/Stepper.tsx';
import { useEffect, useMemo, useState } from 'react';
import { EARMARKS, EARMARK_LABELS, isEarmark, type Earmark } from '../../domain/earmark.ts';
import { npsValue } from '../../domain/nps.ts';
import { openedOnProblem, ppfBalance, ppfMaturity } from '../../domain/ppf.ts';
import { formatIsoDate, isIsoDate, type IsoDate } from '../../lib/dates.ts';
import { formatMoney, money, parseAmountToMinor, type Money } from '../../lib/money.ts';
import { listPpf } from '../../repo/retirement.ts';
import type { HoldingListing, Member, RetirementType, SchemeRate } from '../../repo/types.ts';
import { Caveat, Field } from '../../ui/primitives.tsx';
import type { useHoldings } from './useHoldings.ts';

export const RETIREMENT_LABEL: Record<RetirementType, string> = {
  epf: 'EPF',
  nps: 'NPS',
  ppf: 'PPF',
};

const TYPE_CHOICE: Record<RetirementType, string> = {
  epf: 'EPF: a balance from the passbook',
  nps: 'NPS: units and the NAV',
  ppf: 'PPF: worked out from what is paid in and the notified rate',
};

const CURRENCY = 'INR';

export function AddRetirement({
  listing,
  today,
  onAdd,
  onDone,
  typeField,
}: {
  listing: HoldingListing;
  today: IsoDate;
  onAdd: ReturnType<typeof useHoldings>['addRetirement'];
  /** Closes the form: from its first step, or when it is done. Nothing has been written unless it was added. */
  onDone: () => void;
  /** The Add panel's choice of what is being added, which sits first on the first step. */
  typeField: React.ReactNode;
}) {
  // The same rule as everywhere: a contributor records only against their own.
  const members: readonly Member[] = useMemo(
    () =>
      listing.viewer.canFileForOthers
        ? listing.members.filter((member) => !member.isArchived)
        : listing.members.filter((member) => member.id === listing.viewer.memberId),
    [listing.members, listing.viewer.canFileForOthers, listing.viewer.memberId],
  );

  const [type, setType] = useState<RetirementType>('epf');
  const [name, setName] = useState('');
  const [memberId, setMemberId] = useState(listing.viewer.memberId);
  const [earmark, setEarmark] = useState<Earmark>('none');
  // An EPF's balance, an NPS's units and NAV, a PPF's opening balance: each with the day it is as at.
  const [balance, setBalance] = useState('');
  const [units, setUnits] = useState('');
  const [nav, setNav] = useState('');
  const [asAt, setAsAt] = useState<string>(today);
  const [institution, setInstitution] = useState('');
  const [last4, setLast4] = useState('');
  const [openedOn, setOpenedOn] = useState('');
  const [recordFirst, setRecordFirst] = useState(true);
  const [rates, setRates] = useState<readonly SchemeRate[]>([]);
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [show, setShow] = useState<{ step: number; key: number } | null>(null);
  // A date is marked wrong once it has lost focus, or a step has been tried, and a number that ends in a point is unfinished and not wrong
  // (the same rule as the deposit form): a right entry is not called wrong, or announced as an alert, while it is still being typed.
  const [dateTouched, setDateTouched] = useState(false);
  const unfinished = (text: string): boolean => /^\d+\.$/.test(text.trim());

  // The notified rate, for the offer to record a PPF's first reading. Not being able to read it only withdraws the offer.
  useEffect(() => {
    if (type !== 'ppf') return;
    let live = true;
    void listPpf(listing.household.id)
      .then((ppf) => {
        if (live) setRates(ppf.rates);
      })
      .catch(() => {
        if (live) setRates([]);
      });
    return () => {
      live = false;
    };
  }, [type, listing.household.id]);

  const heading = RETIREMENT_LABEL[type];

  /** An NPS's value from what is typed, so the person sees what the units and the NAV come to before they are added. */
  const npsWorked = useMemo<Money | null>(() => {
    if (type !== 'nps' || units.trim() === '' || nav.trim() === '') return null;
    const result = npsValue(units, nav, CURRENCY);
    return result.ok ? result.value : null;
  }, [type, units, nav]);

  /** A PPF's value on the day, worked out from its opening balance, when the rate is known: what the first reading would be. */
  const ppfWorked = useMemo<Money | null>(() => {
    if (type !== 'ppf' || balance.trim() === '' || !isIsoDate(asAt)) return null;
    let minor: bigint;
    try {
      minor = parseAmountToMinor(balance, CURRENCY);
    } catch {
      return null;
    }
    if (minor <= 0n) return null;
    const view = ppfBalance({
      opening: { date: asAt, balance: money(minor, CURRENCY) },
      entries: [],
      rates: rates.map((rate) => ({ from: rate.effectiveFrom, ratePct: rate.ratePct })),
      on: today,
    });
    return view.ok ? view.value : null;
  }, [type, balance, asAt, rates, today]);

  // Every field is checked as it is typed, and what is wrong is said on the field, in words (docs/design/simple-layout.md section 3). A step's
  // Next waits for its fields to be right, so a problem is never found on the last step about a field on an earlier one.
  const errors: Partial<Record<'balance' | 'units' | 'nav' | 'asAt' | 'last4' | 'openedOn', string>> = {};
  if (type !== 'nps' && balance.trim() !== '' && !unfinished(balance)) {
    let minor: bigint | null = null;
    try {
      minor = parseAmountToMinor(balance, CURRENCY);
    } catch {
      minor = null;
    }
    if (minor === null) errors.balance = 'The balance is an amount, such as 12,34,567.';
    else if (type === 'epf' && minor <= 0n) errors.balance = 'The balance is an amount above nothing, such as 12,34,567.';
    else if (type === 'ppf' && minor < 0n) errors.balance = 'An opening balance cannot be negative.';
  }
  if (type === 'nps') {
    if (units.trim() !== '' && !unfinished(units)) {
      const worked = npsValue(units, '1', CURRENCY);
      if (!worked.ok && worked.reason === 'invalid-units') errors.units = 'The units are a number, such as 1234.5678.';
    }
    if (nav.trim() !== '' && !unfinished(nav) && !npsValue('1', nav, CURRENCY).ok) errors.nav = 'The NAV is a number above nothing, to four decimal places, such as 45.6789.';
  }
  if (asAt !== '' && (!isIsoDate(asAt) || Number(asAt.slice(0, 4)) < 1990)) errors.asAt = 'That is not a date this can be: check the year.';
  else if (isIsoDate(asAt) && asAt > today) errors.asAt = 'It cannot be as at a day after today.';
  if (type === 'ppf' && last4.trim() !== '' && !/^[0-9A-Za-z]{4}$/.test(last4.trim())) {
    errors.last4 = 'Keep only the last four characters of the account, and nothing more.';
  }
  const openedProblem = type === 'ppf' ? openedOnProblem(openedOn, asAt, today) : null;
  if (openedProblem !== null) errors.openedOn = openedProblem;
  const maturity = type === 'ppf' && openedProblem === null && openedOn.trim() !== '' ? ppfMaturity(openedOn) : null;
  const STEP_OF = { balance: 1, units: 1, nav: 1, asAt: 1, last4: 2, openedOn: 2 } as const;

  const submit = async () => {
    setProblem(null);
    const wrong = (Object.keys(errors) as (keyof typeof errors)[]).map((field) => STEP_OF[field]);
    if (wrong.length > 0) {
      setShow({ step: Math.min(...wrong), key: Date.now() });
      return;
    }
    try {
      const date = asAt;
      if (!isIsoDate(date) || Number(date.slice(0, 4)) < 1990) throw new Error('The date it is as at is not a date this can be: check the year.');
      if (date > today) throw new Error('It cannot be as at a day after today.');
      const label = name.trim() === '' ? heading : name.trim();
      const common = { householdId: listing.household.id, memberId, name: label, currency: CURRENCY } as const;
      const withEarmark = earmark === 'none' ? {} : { earmark };

      setBusy(true);
      let result: { valueProblem: string | null };
      if (type === 'epf') {
        if (balance.trim() === '') throw new Error('The balance from the passbook is needed.');
        const amount = money(parseAmountToMinor(balance, CURRENCY), CURRENCY);
        if (amount.minor <= 0n) throw new Error('The balance is above nothing.');
        result = await onAdd({ type, ...common, ...withEarmark }, { date, quantity: '1', amount, note: 'From the passbook' });
      } else if (type === 'nps') {
        const worked = npsValue(units, nav, CURRENCY);
        if (!worked.ok) {
          throw new Error(
            worked.reason === 'invalid-units'
              ? 'The units are a number, such as 1234.5678.'
              : 'The NAV is a number above nothing, to four decimal places, such as 45.6789.',
          );
        }
        result = await onAdd(
          { type, ...common, units: units.trim(), ...withEarmark },
          { date, quantity: units.trim(), amount: worked.value, note: `NAV ${nav.trim()}` },
        );
      } else {
        if (balance.trim() === '') throw new Error('The opening balance is needed: the passbook balance as at the day below.');
        const openingBalance = money(parseAmountToMinor(balance, CURRENCY), CURRENCY);
        if (openingBalance.minor < 0n) throw new Error('An opening balance cannot be negative.');
        result = await onAdd(
          {
            type,
            ...common,
            institution,
            accountLast4: last4.trim(),
            openingDate: date,
            openingBalance,
            ...(openedOn.trim() === '' ? {} : { openedOn: openedOn as IsoDate }),
            ...withEarmark,
          },
          recordFirst && ppfWorked !== null
            ? { date: today, quantity: '1', amount: ppfWorked, note: 'Worked out from the opening balance' }
            : null,
        );
      }
      setName('');
      setBalance('');
      setUnits('');
      setNav('');
      setInstitution('');
      setLast4('');
      setOpenedOn('');
      setEarmark('none');
      if (result.valueProblem !== null) {
        // Added; only its value is missing, and the holding is where to record it.
        setAdded(true);
        setProblem(`Added, but its value could not be recorded: ${result.valueProblem} Record it on the holding.`);
      } else {
        onDone();
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not add that.');
    } finally {
      setBusy(false);
    }
  };

  // What a retirement holding is set aside for: never the emergency fund, since locked money is not emergency cover.
  const setAside = (
    <Select label="Set aside for" value={earmark} onChange={(event) => {
      if (isEarmark(event.target.value)) setEarmark(event.target.value);
    }}>{EARMARKS.filter((option) => option !== 'emergency').map((option) => (
      <option key={option} value={option}>
        {EARMARK_LABELS[option]}
      </option>
    ))}</Select>
  );

  // Two steps of five fields or fewer (docs/design/simple-layout.md section 4): what it is, then what it holds; a PPF has a third.
  const figuresReady =
    (type === 'nps'
      ? units.trim() !== '' && nav.trim() !== '' && !unfinished(units) && !unfinished(nav) && asAt !== ''
      : balance.trim() !== '' && !unfinished(balance) && asAt !== '') &&
    errors.balance === undefined && errors.units === undefined && errors.nav === undefined && errors.asAt === undefined;

  return (
    <Stepper
      title="Add a holding"
      finishLabel={`Add the ${heading}`}
      busy={busy}
      problem={problem}
      done={added}
      show={show}
      onCancel={onDone}
      onFinish={submit}
      steps={[
        {
          name: 'What it is',
          ready: true,
          content: (
            <>
              {typeField}
              <Select label="Which" value={type} onChange={(event) => {
                setType(event.target.value as RetirementType);
                setProblem(null);
              }}>{(Object.keys(TYPE_CHOICE) as RetirementType[]).map((option) => (
                <option key={option} value={option}>
                  {TYPE_CHOICE[option]}
                </option>
              ))}</Select>
              <Field label="What it is" placeholder={type === 'nps' ? 'NPS Tier I' : heading} value={name} onChange={(event) => { setName(event.target.value); }} />
              <Select label="Held by" value={memberId} onChange={(event) => {
                setMemberId(event.target.value);
              }}>{members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.displayName}
                </option>
              ))}</Select>
            </>
          ),
        },
        {
          name: type === 'nps' ? 'Units and NAV' : 'Balance',
          ready: figuresReady,
          content: (
            <>
              {type === 'nps' ? (
                <>
                  <Field label="Units" numeric inputMode="decimal" placeholder="1234.5678" required error={errors.units ?? null} value={units} onChange={(event) => { setUnits(event.target.value); }} />
                  <Field label="NAV" numeric inputMode="decimal" placeholder="45.6789" required error={errors.nav ?? null} value={nav} onChange={(event) => { setNav(event.target.value); }} />
                </>
              ) : (
                <Field
                  label={type === 'ppf' ? 'Opening balance' : 'Balance from the passbook'}
                  numeric
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                  error={errors.balance ?? null}
                  value={balance}
                  onChange={(event) => {
                    setBalance(event.target.value);
                  }}
                />
              )}
              <Field label="As at" type="date" required error={dateTouched || show !== null ? (errors.asAt ?? null) : null} onBlur={() => { setDateTouched(true); }} value={asAt} onChange={(event) => { setAsAt(event.target.value); }} />
              {type === 'ppf' && (
                <>
                  <p className="note">
                    The opening balance should be as at a 31 March credit, or the day the account opened.
                    <Caveat tone="info" label="Why the opening balance is as at a 31 March credit">
                      A PPF&rsquo;s interest is credited once a year, on 31 March, and the passbook balance on any other day leaves out
                      what has accrued since. The app works the balance out from here, but it cannot know interest it was not told
                      about, so an opening balance as at a credit (or the day the account opened) is the one it can be exact from.
                    </Caveat>
                  </p>
                </>
              )}
              {type !== 'ppf' && setAside}
              {type === 'nps' && npsWorked !== null && (
                <p className="note">
                  {units.trim()} units at {nav.trim()} is <strong>{formatMoney(npsWorked)}</strong>, recorded as its first reading.
                </p>
              )}
              {type === 'epf' && (
                <p className="note">
                  Typed from the passbook once the interest is credited, and again each quarter. Nothing is estimated between.
                </p>
              )}
              {type === 'ppf' && ppfWorked !== null && (
                <label className="flex items-start gap-2.5">
                  <input type="checkbox" className="mt-1" checked={recordFirst} onChange={(event) => { setRecordFirst(event.target.checked); }} />
                  <span className="note">
                    Record today&rsquo;s value, <strong>{formatMoney(ppfWorked)}</strong>, as its first reading, so it is counted
                    from the start. Worked out from the opening balance.
                  </span>
                </label>
              )}
            </>
          ),
        },
        // A PPF is also an account somewhere, which is a step of its own: the figures are two, and this is three (docs/design/simple-layout.md section 4).
        ...(type === 'ppf'
          ? [
              {
                name: 'Where it is held',
                ready: errors.last4 === undefined && errors.openedOn === undefined,
                content: (
                  <>
                    <Field label="Bank or post office" maxLength={80} value={institution} onChange={(event) => { setInstitution(event.target.value); }} />
                    <Field label="Last four" maxLength={4} error={errors.last4 ?? null} value={last4} onChange={(event) => { setLast4(event.target.value); }} />
                    <Field
                      label="Opened on"
                      type="date"
                      error={errors.openedOn ?? null}
                      hint={
                        maturity === null
                          ? 'Optional. With it, the Calendar shows when the account matures. Without it, the Calendar says nothing about that.'
                          : `It matures on ${formatIsoDate(maturity)}, 31 March of the fifteenth financial year after the one it opened in.`
                      }
                      value={openedOn}
                      onChange={(event) => { setOpenedOn(event.target.value); }}
                    />
                    {setAside}
                  </>
                ),
              },
            ]
          : []),
      ]}
    />
  );
}

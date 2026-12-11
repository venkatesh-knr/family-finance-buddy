/**
 * The plan: what the household intends to spend, and what that implies.
 *
 * This is the workbook's Expense sheet, replaced. The order of the cards is the
 * order of that sheet's argument — what things cost, what is already committed,
 * what those add to in a year, and what that means for retiring. The headline
 * figure sits at the top because it is the one anybody actually came for, and
 * every number below it is shown so the headline can be checked rather than
 * believed.
 */

import { Select } from '../../ui/Select.tsx';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { exactMoney, formatMoney, money, parseAmountToMinor, type Money } from '../../lib/money.ts';
import { convert } from '../../domain/fx.ts';
import { listRates, type FxRate } from '../../repo/rates.ts';
import type {
  CommitmentCadence,
  LiabilityKind,
  PlanListing,
} from '../../repo/types.ts';
import { COMMITMENT_CADENCES, LIABILITY_KINDS } from '../../repo/types.ts';
import { canPlan } from '../../repo/planning.ts';
import { JoinHousehold } from '../household/JoinHousehold.tsx';
import { CATEGORY_CATALOGUE } from './categoryCatalogue.ts';
import {
  Amount,
  Button,
  Card,
  Caveat,
  Field,
  Loading,
  Notice,
  Pill,
  Problem,
  RowAction,
  Stat,
} from '../../ui/primitives.tsx';
import { useAccountChoices } from '../holdings/useAccountChoices.ts';
import { DraftNumber } from './DraftNumber.tsx';
import { FireIncome } from './FireIncome.tsx';
import { FireReadout } from './FireReadout.tsx';
import { LoanDueDay } from './LoanDueDay.tsx';
import { parseDueDay } from './loanDueDay.ts';
import { LoanPayments } from './LoanPayments.tsx';
import { useLoanPaymentList } from './useLoanPaymentList.ts';
import { usePlan, type CategoryPlan } from './usePlan.ts';

const MULTIPLIERS = [25, 30, 50];

/**
 * The planning cards, which now live on Expenses.
 *
 * There was a Plan tab holding four cards, and it turned out they answered two
 * different questions. Three of them ask "what do we intend to spend, and did
 * we": the annual total, the category envelopes, and the loans and policies.
 * That last one belongs here rather than in a screen about debt, because the
 * annual total already counts it — a commitment leaves the account like any
 * other outgoing, and a plan that omitted it would understate the year.
 *
 * The fourth asks when work becomes optional, which is not an expense question
 * at all. It has its own screen below.
 */
/**
 * When work becomes optional — and the whole chain that produces the number.
 *
 * Every term is here, in the order somebody would ask about them: the target,
 * then the annual expense it is a multiple of, then the envelopes and
 * commitments that annual expense is the sum of. Nothing on this screen is
 * asserted; each card is the working for the one above it.
 *
 * Drilling down rather than building up. An earlier arrangement put the
 * inputs first and the target last, which reads well as an argument and badly
 * as a screen: somebody opening FIRE wants the number, and having to scroll
 * past three cards of detail to reach it puts the workings in the way of the
 * result. Headline first, evidence beneath.
 */
export function FireScreen({
  privacy,
  householdId,
  displayCurrency,
}: {
  privacy: boolean;
  householdId: string | null;
  /** Empty for the household's own currency. A device setting (§366). */
  displayCurrency: string;
}) {
  const plan = usePlan(householdId);

  /**
   * Rates, for reading the target in another currency.
   *
   * Only the figures somebody reads are converted — the target and its ladder.
   * The plan rows below are editable, and a field converted for display is a
   * field somebody types into in one currency and stores in another.
   */
  const [rates, setRates] = useState<readonly FxRate[]>([]);

  useEffect(() => {
    if (householdId === null) return;
    let live = true;
    listRates(householdId)
      .then((next) => {
        if (live) setRates(next);
      })
      .catch(() => {
        if (live) setRates([]);
      });
    return () => {
      live = false;
    };
  }, [householdId]);

  if (plan.loading) return <Loading className="py-4.5" />;
  if (plan.noHousehold) return <JoinHousehold onJoined={plan.reload} />;
  if (plan.problem !== null && plan.listing === null) return <Problem>{plan.problem}</Problem>;
  if (plan.listing === null) return null;

  const editable = canPlan(plan.listing.viewer.role);

  return (
    <div className="flex flex-col gap-2.5">
      <FireReadout plan={plan} privacy={privacy} editable={editable} displayCurrency={displayCurrency} />
      <FireIncome
        householdId={plan.listing.household.id}
        currency={plan.listing.household.baseCurrency ?? 'INR'}
        memberId={plan.listing.viewer.memberId}
        mayAskHousehold={plan.listing.viewer.role === 'owner' || plan.listing.viewer.role === 'partner'}
        severalMembers={plan.listing.members.filter((member) => !member.isArchived).length > 1}
        canRecord={plan.listing.viewer.canRecord}
        // A plan with nothing in it has no year of spending, as the read-out above says in refusing a number; the year is not worked out against ₹0.
        annualExpense={plan.annual !== null && plan.annual.total.minor > 0n ? plan.annual.total : null}
        planIncomplete={(plan.annual?.unplanned.length ?? 0) > 0}
        privacy={privacy}
      />
      <FireCard
        plan={plan}
        privacy={privacy}
        displayCurrency={displayCurrency}
        rates={rates}
      />
      <AnnualSummary plan={plan} privacy={privacy} />
      <Categories plan={plan} privacy={privacy} editable={editable} />
      <Commitments plan={plan} privacy={privacy} editable={editable} />

      {!editable && (
        <p className="note">
          Your role is <strong>{plan.listing.viewer.role}</strong>, which can read the plan but not
          set it. Recording what was spent and deciding what to spend are different rights, and the
          database enforces the difference rather than this screen.
        </p>
      )}
    </div>
  );
}

/** The headline, with the arithmetic beside it rather than behind it. */
function AnnualSummary({
  plan,
  privacy,
}: {
  plan: ReturnType<typeof usePlan>;
  privacy: boolean;
}) {
  const { annual, fy } = plan;

  if (annual === null) {
    return (
      <Card title="Annual expense">
        <Problem>
          The plan mixes currencies, so there is no single total. Convert each figure at its own
          date first.
        </Problem>
      </Card>
    );
  }

  return (
    <Card
      title="Annual expense"
      // A figure you consult, not one you work in — and five cards of
      // consulting sat between quick add and the ledger on a phone. Folded, it
      // still says the total in its summary, which is the part anybody
      // scrolling past actually wanted.
      collapsible
      defaultOpen={false}
      summary={`${formatMoney(annual.total, { privacy, compact: true })} planned this year.`}
      aside={
        <span className="flex flex-wrap items-center gap-2.5">
          <span className="note">
            FY {fy}–{String((fy + 1) % 100).padStart(2, '0')}
          </span>
          <Caveat tone="info" label="How the annual figure is put together">
            Monthly figures are counted twelve times, yearly once. Loans and policies are counted
            because they leave the account like anything else — a plan that omitted them would
            understate the year and, through it, everything built on it.
          </Caveat>
        </span>
      }
    >
      <p
        className="figure"
        style={{ color: 'var(--ink)' }}
        title={exactMoney(annual.total, privacy) ?? undefined}
      >
        <Amount value={annual.total} privacy={privacy} compact />
      </p>

      <dl className="mt-3.5 flex flex-wrap gap-x-9 gap-y-2.5">
        <Stat label="Categories">{formatMoney(annual.bySource.category, { privacy })}</Stat>
        <Stat label="Loans">{formatMoney(annual.bySource.liability, { privacy })}</Stat>
        <Stat label="Policies">{formatMoney(annual.bySource.policy, { privacy })}</Stat>
        <Stat label="Compulsory">{formatMoney(annual.compulsory, { privacy })}</Stat>
      </dl>

      {annual.unplanned.length > 0 && (
        <div className="mt-3.5">
          <Notice names={annual.unplanned} namesLabel="Which ones">
            {annual.unplanned.length === 1
              ? '1 category has no planned figure'
              : `${String(annual.unplanned.length)} categories have no planned figure`}
            , so this total is a floor rather than an estimate.
          </Notice>
        </div>
      )}

    </Card>
  );
}


/**
 * The target, and what it becomes as prices rise.
 *
 * A retirement number is about a year — the one you are aiming at — so that
 * year leads and the ladder supports it. Showing every year of a projection as
 * a table of equal rows says none of them matters more than the others, which
 * is false: one of them is the answer and the rest are context.
 *
 * The horizon and the multiple are both the reader's to choose. Twenty-five
 * times is the four-percent rule and six per cent is a guess about India;
 * neither is a fact, and an app that hard-codes them is quietly asserting they
 * are.
 */
function FireCard({
  plan,
  privacy,
  displayCurrency,
  rates,
}: {
  plan: ReturnType<typeof usePlan>;
  privacy: boolean;
  displayCurrency: string;
  rates: readonly FxRate[];
}) {
  const {
    ladder,
    multiplier,
    setMultiplier,
    inflationPct,
    setInflationPct,
    yearsAhead,
    setYearsAhead,
    annual,
    today,
  } = plan;
  const [everyYear, setEveryYear] = useState(false);

  if (annual === null) return null;

  const reading = displayCurrency === '' ? annual.total.currency : displayCurrency;

  /**
   * A figure to read, in the currency this device asked for.
   *
   * At today's rate, which is right here and wrong for a transaction: a target
   * is a statement about now, not a thing that happened on a date. Where no
   * rate covers today the original is shown rather than a guess — the currency
   * in the formatted figure says which one it is.
   */
  const read = (amount: Money): Money => {
    const converted = convert(amount, reading, rates, today);
    return converted.ok ? converted.amount : amount;
  };

  const target = ladder[ladder.length - 1];
  const baseYear = ladder[0]?.year ?? 0;

  // Milestones rather than a row per year: the first, the last, and every
  // fifth in between. A long projection is otherwise a wall of numbers that
  // differ from their neighbours by six per cent and from the point by more.
  const shown = everyYear
    ? ladder
    : ladder.filter(
        (step, index) => index === 0 || index === ladder.length - 1 || (step.year - baseYear) % 5 === 0,
      );

  return (
    <Card
      collapsible
      defaultOpen={false}
      summary={
        target === undefined
          ? 'Not set up yet.'
          : `${formatMoney(read(target.target), { privacy, compact: true })} in ${String(target.year)}, at ${String(multiplier)}× the year's spending.`
      }
      title="FIRE target"
      aside={
        <span className="flex flex-wrap items-center gap-2.5">
          <Caveat tone="info" label="How the ladder is built, and what it does not claim">
            Each year is the one before it plus {inflationPct}%, compounded, and the ladder starts at
            this year rather than at whenever it was last set up — which is how a target quietly stops
            being enough. Which multiple is right is a judgement about risk, so the app shows what you
            ask for and recommends nothing.
          </Caveat>
        <label className="flex items-center gap-2">
          <span className="label">Retiring in</span>
          {/* Bounded at sixty: beyond that the compounding dominates and the figure stops being a plan
              and becomes a curiosity. */}
          <DraftNumber
            className="field field-num w-[62px]"
            value={yearsAhead}
            range={{ min: 0, max: 60, integer: true }}
            onSave={setYearsAhead}
          />
          <span className="note">years</span>
        </label>
        </span>
      }
    >
      {target !== undefined && (
        <div className="mb-4.5">
          <p
            className="figure"
            style={{ color: 'var(--ink)' }}
            title={exactMoney(read(target.target), privacy) ?? undefined}
          >
            <Amount value={read(target.target)} privacy={privacy} compact />
          </p>
          <p className="note">
            what {multiplier}× your spending would cost in <strong>{target.year}</strong>, if prices
            rise {inflationPct}% a year
            {reading !== annual.total.currency &&
              ` · read in ${reading} at today's rate; the plan itself is in ${annual.total.currency}`}
          </p>

          {/*
            The sum, written out. It is the whole reason the annual total sits
            above this card rather than on another screen: every term here is
            a figure the reader can see and change, so the target stops being
            something the app asserts and becomes something it shows.
          */}
          <p className="note mt-2.5">
            <span className="tabular-nums">{formatMoney(read(annual.total), { privacy })}</span> a year, ×{' '}
            {multiplier}, compounded at {inflationPct}% for{' '}
            {target.year - (ladder[0]?.year ?? target.year)}{' '}
            {target.year - (ladder[0]?.year ?? target.year) === 1 ? 'year' : 'years'}.
          </p>
        </div>
      )}

      <div className="mb-3.5 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="label">Multiple of annual spending</span>
          <span className="flex flex-wrap items-center gap-2.5">
            <span className="segmented" role="group" aria-label="Multiplier">
              {MULTIPLIERS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={multiplier === option}
                  onClick={() => {
                    setMultiplier(option);
                  }}
                >
                  {option}×
                </button>
              ))}
            </span>
            <DraftNumber
              className="field field-num w-[76px]"
              ariaLabel="Custom multiple"
              value={multiplier}
              range={{ min: 1, max: 200, integer: false }}
              onSave={setMultiplier}
            />
            <span className="note">× — or any figure you prefer</span>
          </span>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="label">Inflation</span>
          <span className="flex items-center gap-2">
            <DraftNumber
              className="field field-num w-[62px]"
              value={inflationPct}
              range={{ min: 0, max: 100, integer: false }}
              onSave={setInflationPct}
            />
            <span className="note">% a year</span>
          </span>
        </label>
      </div>

      <div className="scroll-x">
        <table className="w-full border-collapse text-cell">
          <thead>
            <tr>
              <th
                scope="col"
                className="micro-label px-2.5 py-2 text-left"
                style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--line)' }}
              >
                Year
              </th>
              <th
                scope="col"
                className="micro-label px-2.5 py-2 text-right"
                style={{ background: 'var(--surface-2)', borderBottom: '1px solid var(--line)' }}
              >
                Target at {multiplier}×
              </th>
            </tr>
          </thead>
          <tbody className="row-separated">
            {shown.map((step) => {
              const isTarget = step.year === target?.year;
              const isToday = step.year === baseYear;
              return (
                <tr key={step.year}>
                  <td
                    className="num px-2.5 py-2"
                    style={{ color: isTarget || isToday ? 'var(--ink)' : 'var(--muted)' }}
                  >
                    {step.year}
                    {isToday && <span className="note"> · today</span>}
                    {isTarget && !isToday && <span className="note"> · your target</span>}
                  </td>
                  <td
                    className="num px-2.5 py-2 text-right"
                    style={{ color: 'var(--ink)', fontWeight: isTarget ? 600 : 400 }}
                  >
                    {formatMoney(read(step.target), { privacy })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {ladder.length > 3 && (
        <button
          type="button"
          className="note mt-2.5 underline"
          onClick={() => {
            setEveryYear((on) => !on);
          }}
        >
          {everyYear ? 'Show milestones only' : `Show all ${String(ladder.length)} years`}
        </button>
      )}

    </Card>
  );
}

function Categories({
  plan,
  privacy,
  editable,
}: {
  plan: ReturnType<typeof usePlan>;
  privacy: boolean;
  editable: boolean;
}) {
  const { rows, listing } = plan;
  const [showArchived, setShowArchived] = useState(false);

  const visible = useMemo(
    () => rows.filter((row) => showArchived || !row.isArchived),
    [rows, showArchived],
  );

  // Grouped by nature, because that is the workbook's primary split and the
  // one that means something: what the household must spend, and what it
  // chooses to.
  const groups = useMemo(
    () => [
      { nature: 'fixed' as const, label: 'Compulsory', rows: visible.filter((r) => r.nature === 'fixed') },
      { nature: 'variable' as const, label: 'As needed', rows: visible.filter((r) => r.nature === 'variable') },
    ],
    [visible],
  );

  const plannedCount = rows.filter((r) => r.monthly !== null || r.yearly !== null).length;

  if (listing === null) return null;

  return (
    <Card
      title="Spending plan"
      collapsible
      // Folded, like the other planning cards (the owner's call on the mock-vs-build review, item 7): the board ends
      // at what a year costs, and the planning that sets it waits below, one press away, until Goals is built.
      defaultOpen={false}
      summary={
        rows.length === 0
          ? 'None yet.'
          : `${String(rows.length)} categories, ${String(plannedCount)} with a planned figure.`
      }
      aside={
        <button
          type="button"
          className="note underline"
          onClick={() => {
            setShowArchived((on) => !on);
          }}
        >
          {showArchived ? 'Hide archived' : 'Show archived'}
        </button>
      }
    >
      {rows.length === 0 ? (
        <div className="flex flex-col gap-3">
          <p className="note">
            Nothing here yet. Pick the ones this household actually spends on — the rest can be
            added later, and anything missing goes in by name below.
          </p>
          {editable && <SuggestionPicker plan={plan} existing={[]} />}
        </div>
      ) : (
        <div className="flex flex-col gap-4.5">
          {groups.map((group) =>
            group.rows.length === 0 ? null : (
              <div key={group.nature} className="flex flex-col gap-2.5">
                <span className="label">
                  {group.label} · {group.rows.length}
                </span>
                {group.rows.map((row) => (
                  <CategoryRow
                    key={row.categoryId}
                    row={row}
                    currency={listing.household.baseCurrency}
                    privacy={privacy}
                    editable={editable}
                    onSave={plan.saveBudget}
                    onArchive={plan.setArchived}
                  />
                ))}
              </div>
            ),
          )}
        </div>
      )}

      {editable && rows.length > 0 && (
        <>
          <NewCategory onAdd={plan.createCategory} />

          {/*
            Folded, because a household that has already set this up is not
            looking for suggestions — but one that thought of something later
            should not have to remember the exact name themselves. Anything
            already here is filtered out of the list rather than offered again.
          */}
          <details className="mt-3.5">
            <summary className="notice-toggle">Add from the suggestions</summary>
            <div className="mt-3">
              <SuggestionPicker plan={plan} existing={rows.map((row) => row.name)} />
            </div>
          </details>
        </>
      )}
    </Card>
  );
}

function CategoryRow({
  row,
  currency,
  privacy,
  editable,
  onSave,
  onArchive,
}: {
  row: CategoryPlan;
  currency: string;
  privacy: boolean;
  editable: boolean;
  onSave: (categoryId: string, cadence: 'monthly' | 'yearly', planned: bigint) => Promise<void>;
  onArchive: (categoryId: string, archived: boolean) => Promise<void>;
}) {
  return (
    <div className="edit-row">
      <span className="edit-row-name">
        <span style={{ color: 'var(--ink)' }}>{row.name}</span>
        <Pill tone={row.nature === 'fixed' ? 'own' : 'neutral'}>
          {row.nature === 'fixed' ? 'compulsory' : 'as needed'}
        </Pill>
        {/* Said in a word. Dimming the whole row said it in opacity alone, and took the labels under 3:1. */}
        {row.isArchived && <Pill tone="warn">archived</Pill>}
      </span>

      <span className="edit-row-fields">
        <BudgetField
          label="Monthly"
          current={row.monthly?.planned ?? null}
          currency={currency}
          privacy={privacy}
          editable={editable && !row.isArchived}
          onSave={(minor) => onSave(row.categoryId, 'monthly', minor)}
        />
        <BudgetField
          label="Yearly"
          current={row.yearly?.planned ?? null}
          currency={currency}
          privacy={privacy}
          editable={editable && !row.isArchived}
          onSave={(minor) => onSave(row.categoryId, 'yearly', minor)}
        />
      </span>

      {editable && (
        <span className="edit-row-act">
          <RowAction
            icon={row.isArchived ? 'restore' : 'archive'}
            label={row.isArchived ? `Restore ${row.name}` : `Archive ${row.name}`}
            onClick={() => {
              void onArchive(row.categoryId, !row.isArchived);
            }}
          />
        </span>
      )}
    </div>
  );
}

/**
 * One planned figure, edited in place.
 *
 * Blank means unplanned rather than zero, and the two are shown differently:
 * an empty field says nobody has decided, a zero says somebody decided nothing.
 * The annual total treats them differently too.
 */
function BudgetField({
  label,
  current,
  currency,
  privacy,
  editable,
  onSave,
}: {
  label: string;
  current: { minor: bigint; currency: string } | null;
  currency: string;
  privacy: boolean;
  editable: boolean;
  onSave: (minor: bigint) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const shown = current === null ? '' : (Number(current.minor) / 100).toString();

  const commit = useCallback(async () => {
    if (draft === null) return;
    const text = draft.trim();
    setDraft(null);
    if (text === '' || text === shown) return;

    setBusy(true);
    try {
      await onSave(parseAmountToMinor(text, currency));
    } catch {
      // The field returns to the stored value; the row above says what failed.
    } finally {
      setBusy(false);
    }
  }, [draft, shown, onSave, currency]);

  // A figure typed into a box is its digits in the markup, so privacy mode, which removes an amount and does
  // not hide it, shows the masked text instead of the input while it is on. The same for a role that cannot
  // edit. Switch privacy off to change the figure.
  if (!editable || privacy) {
    return (
      <span className="w-[7rem] shrink-0">
        <span className="label">{label}</span>
        <span className="num block" style={{ color: 'var(--ink-2)' }}>
          {current === null ? <span className="note">—</span> : formatMoney(current, { privacy })}
        </span>
      </span>
    );
  }

  return (
    <label className="flex w-[7rem] shrink-0 flex-col gap-1">
      <span className="label">{label}</span>
      <input
        className="field field-num"
        inputMode="decimal"
        placeholder="—"
        disabled={busy}
        value={draft ?? shown}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
        onBlur={() => {
          void commit();
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.currentTarget.blur();
          if (event.key === 'Escape') setDraft(null);
        }}
      />
    </label>
  );
}

/**
 * The suggestion list, as checkboxes.
 *
 * It replaces a single button that inserted thirty-six categories in one go.
 * That button was quick and it was also a decision made on somebody else's
 * behalf: a household without a scooty got an "Insurance Scooty" envelope and
 * had to go and archive it, and twenty-two untouched categories is what that
 * looks like a month later.
 *
 * Nothing is ticked to begin with. A pre-ticked list is the same imposition
 * with an extra step, and the whole point is that the household says which of
 * these it actually spends on.
 */
function SuggestionPicker({
  plan,
  existing,
}: {
  plan: ReturnType<typeof usePlan>;
  existing: readonly string[];
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Compared case-insensitively and trimmed, because "Fuel" and "fuel " are
  // the same envelope to a person and two rows to the database.
  const taken = useMemo(
    () => new Set(existing.map((name) => name.trim().toLowerCase())),
    [existing],
  );

  const toggle = (name: string) => {
    setChosen((was) => {
      const next = new Set(was);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const submit = async () => {
    const items = CATEGORY_CATALOGUE.flatMap((group) =>
      group.items.filter((item) => chosen.has(item.name)),
    );
    if (items.length === 0) return;

    setBusy(true);
    setProblem(null);
    try {
      await plan.addSuggested(items);
      setChosen(new Set());
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not add those.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      {CATEGORY_CATALOGUE.map((group) => {
        const available = group.items.filter((item) => !taken.has(item.name.toLowerCase()));
        if (available.length === 0) return null;

        return (
          <div key={group.group} className="flex flex-col gap-1.5">
            <span className="label">
              {group.group}
              {/*
                Said where the choice is made, not in a note somebody scrolls
                past. A loan and a policy already reach the annual expense from
                their own rows below; a budget on the matching category as well
                would count the commitment twice and inflate the FIRE target by
                every loan the household has.
              */}
              {group.group === 'Loans and premiums' && (
                <Caveat tone="info" label="What these categories are for">
                  For recording what actually left the account. The plan already counts your loans
                  and policies from their own rows further down this screen, so leave these without
                  a budget — giving one a budget as well would count the same commitment twice and
                  push the FIRE target up by it.
                </Caveat>
              )}
            </span>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5">
              {available.map((item) => (
                <label key={item.name} className="flex items-center gap-1.5 text-caption">
                  <input
                    type="checkbox"
                    checked={chosen.has(item.name)}
                    onChange={() => {
                      toggle(item.name);
                    }}
                  />
                  <span style={{ color: 'var(--ink)' }}>{item.name}</span>
                  {item.nature === 'fixed' && <Pill tone="own">compulsory</Pill>}
                </label>
              ))}
            </div>
          </div>
        );
      })}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" disabled={busy || chosen.size === 0} onClick={() => void submit()}>
          {busy
            ? 'Adding…'
            : chosen.size === 0
              ? 'Choose some to add'
              : `Add ${String(chosen.size)} ${chosen.size === 1 ? 'category' : 'categories'}`}
        </Button>
        {chosen.size > 0 && (
          <button
            type="button"
            className="note underline"
            onClick={() => {
              setChosen(new Set());
            }}
          >
            Clear
          </button>
        )}
      </div>

      {problem !== null && <Problem>{problem}</Problem>}

      <div className="note mt-2.5">
        <Caveat tone="info" label="What compulsory means on these">
          Marked <strong>compulsory</strong> where the spend arrives whether or not anybody decides
          to — a fee, a premium, a bill. It is a starting guess: the same name is a commitment in
          one household and a choice in another, and it is editable afterwards.
        </Caveat>
      </div>

    </div>
  );
}

function NewCategory({
  onAdd,
}: {
  onAdd: (name: string, nature: 'fixed' | 'variable') => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [nature, setNature] = useState<'fixed' | 'variable'>('variable');
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="mt-3.5 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void (async () => {
          setBusy(true);
          try {
            await onAdd(name, nature);
            setName('');
          } finally {
            setBusy(false);
          }
        })();
      }}
    >
      <div className="w-full sm:w-auto sm:min-w-[170px] sm:flex-1">
        <Field
          label="New category"
          placeholder="Something you spend on"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </div>
      <Select label="Nature" className="flex w-full flex-col gap-1.5 sm:w-[150px] sm:shrink-0" value={nature} onChange={(event) => {
            setNature(event.target.value as 'fixed' | 'variable');
          }}><option value="fixed">compulsory</option><option value="variable">as needed</option></Select>
      <Button type="submit" disabled={busy || name.trim() === ''}>
        Add a category
      </Button>
    </form>
  );
}

function Commitments({
  plan,
  privacy,
  editable,
}: {
  plan: ReturnType<typeof usePlan>;
  privacy: boolean;
  editable: boolean;
}) {
  const { listing } = plan;
  // The payments on the loans, and the accounts they may leave (ledger-income.md section 4c). Read here, once for the card and not once a loan.
  const householdId = listing?.household.id ?? null;
  const paymentList = useLoanPaymentList(householdId);
  const accountList = useAccountChoices(householdId);
  // A row of the Calendar opens the loans (`#/fire?section=loans`): the card is open and in view. Read once, as the screen opens.
  const [wanted] = useState(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('section') === 'loans');
  const here = useRef<HTMLDivElement>(null);
  const ready = listing !== null;
  useEffect(() => {
    if (wanted && ready) here.current?.scrollIntoView({ block: 'start' });
  }, [wanted, ready]);
  if (listing === null) return null;

  const count = listing.liabilities.length + listing.policies.length;

  return (
    <div ref={here} id="loans-and-policies" style={{ scrollMarginTop: '1rem' }}>
    <Card
      title="Loans and policies"
      aside={
        <Caveat tone="info" label="What these count toward, and what they do not">
          These leave the account like any other spending and count toward the year. A policy&rsquo;s
          cover, renewal and the rest are on Insurance, under More, where policies are added and changed;
          this list shows the premium each one adds to the year. A loan&rsquo;s balance is set here, because
          it reduces net worth and a policy does not.
        </Caveat>
      }
      collapsible
      // Folded, like the other planning cards (item 7 of the mock-vs-build review). These are set once a year and
      // read rarely.
      defaultOpen={wanted}
      summary={count === 0 ? 'None yet.' : `${String(count)} recorded.`}
    >

      {paymentList.failed && <p className="note">The payments on loans could not be read just now, so none is listed.</p>}
      {listing.liabilities.length === 0 && listing.policies.length === 0 ? (
        <p className="note">Nothing recorded yet.</p>
      ) : (
        <ul className="row-separated">
          {listing.liabilities.map((liability) => (
            <CommitmentRow
              key={liability.id}
              name={liability.name}
              kind={liability.kind.replace(/_/g, ' ')}
              amount={liability.instalment}
              cadence={liability.cadence}
              inactive={liability.isClosed}
              privacy={privacy}
              owed={liability.cardAccountId !== undefined && liability.cardAccountId !== null ? (liability.outstanding === null ? 'from its card’s statements' : `${formatMoney(liability.outstanding, { privacy })} owed`) : undefined}
            >
              <LoanDueDay liability={liability} editable={editable} onChanged={plan.reload} />
              <LoanPayments
                liability={liability}
                householdId={listing.household.id}
                payments={paymentList.payments}
                accounts={accountList.accounts}
                accountsFailed={accountList.failed}
                paymentsState={paymentList.failed ? 'failed' : paymentList.loaded ? 'read' : 'reading'}
                editable={editable}
                privacy={privacy}
                onChanged={paymentList.reload}
              />
            </CommitmentRow>
          ))}
          {listing.policies.map((policy) => (
            <CommitmentRow
              key={policy.id}
              name={policy.name}
              kind={policy.kind.replace(/_/g, ' ')}
              amount={policy.premium}
              cadence={policy.cadence}
              inactive={policy.isLapsed}
              privacy={privacy}
            />
          ))}
        </ul>
      )}

      {editable && <NewCommitment plan={plan} />}
    </Card>
    </div>
  );
}

function CommitmentRow({
  name,
  kind,
  amount,
  cadence,
  inactive,
  privacy,
  owed,
  children,
}: {
  name: string;
  kind: string;
  amount: { minor: bigint; currency: string } | null;
  cadence: CommitmentCadence;
  inactive: boolean;
  privacy: boolean;
  /** A card's EMI debt has no instalment to show: what it owes, in words, in its place. */
  owed?: string | undefined;
  /** What sits under the row: a loan's payments. */
  children?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2.5 py-2.5">
      <span className="flex flex-wrap items-center gap-2">
        <span style={{ color: 'var(--ink)' }}>{name}</span>
        <Pill tone="neutral">{kind}</Pill>
        {inactive && <Pill tone="due">not counted</Pill>}
      </span>
      <span className="tabular-nums" style={{ color: 'var(--ink)' }}>
        {owed !== undefined ? (
          owed
        ) : (
          <>
            {amount === null ? <span className="note">not set</span> : formatMoney(amount, { privacy })}
            <span className="note"> / {cadence.replace(/_/g, ' ')}</span>
          </>
        )}
      </span>
      {children}
    </li>
  );
}

function NewCommitment({ plan }: { plan: ReturnType<typeof usePlan> }) {
  const { listing } = plan;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<string>('home_loan');
  const [amount, setAmount] = useState('');
  const [cadence, setCadence] = useState<CommitmentCadence>('yearly');
  const [dueDay, setDueDay] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const kinds = LIABILITY_KINDS;

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      if (listing === null) return;
      setProblem(null);

      let minor: bigint;
      try {
        minor = parseAmountToMinor(amount, listing.household.baseCurrency);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'That is not an amount.');
        return;
      }

      // The day is read before anything is written, so a day that is wrong is said, and the loan is not added without it.
      const day = cadence === 'monthly' ? parseDueDay(dueDay) : ({ ok: true, day: null } as const);
      if (!day.ok) {
        setProblem(day.problem);
        return;
      }

      setBusy(true);
      try {
        const common = {
          householdId: listing.household.id,
          name,
          cadence,
        };
        await plan.createLiability({
          ...common,
          kind: kind as LiabilityKind,
          instalment: money(minor, listing.household.baseCurrency),
          dueDay: day.day,
        });
        setName('');
        setAmount('');
        setDueDay('');
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not add that.');
      } finally {
        setBusy(false);
      }
    },
    [amount, cadence, dueDay, kind, listing, name, plan],
  );

  return (
    <form
      className="mt-3.5 flex flex-wrap items-end gap-3"
      onSubmit={(event) => {
        void submit(event);
      }}
    >
      <div className="w-full sm:w-auto sm:min-w-[160px] sm:flex-1">
        <Field
          label="Name"
          placeholder="Home loan"
          required
          value={name}
          onChange={(event) => {
            setName(event.target.value);
          }}
        />
      </div>

      <Select label="Kind" className="flex w-full flex-col gap-1.5 sm:w-[150px] sm:shrink-0" value={kind} onChange={(event) => {
            setKind(event.target.value);
          }}>{kinds.map((option) => (
            <option key={option} value={option}>
              {option.replace(/_/g, ' ')}
            </option>
          ))}</Select>

      <div className="w-full sm:w-[130px] sm:shrink-0">
        <Field
          label="Amount"
          numeric
          inputMode="decimal"
          placeholder="0.00"
          required
          value={amount}
          onChange={(event) => {
            setAmount(event.target.value);
          }}
        />
      </div>

      <Select label="Every" className="flex w-full flex-col gap-1.5 sm:w-[140px] sm:shrink-0" value={cadence} onChange={(event) => {
            setCadence(event.target.value as CommitmentCadence);
          }}>{COMMITMENT_CADENCES.map((option) => (
            <option key={option} value={option}>
              {option.replace(/_/g, ' ')}
            </option>
          ))}</Select>

      {cadence === 'monthly' && (
        <div className="w-full sm:w-[130px] sm:shrink-0">
          <Field
            label="Day of the month"
            numeric
            inputMode="numeric"
            placeholder="5"
            value={dueDay}
            onChange={(event) => {
              setDueDay(event.target.value);
            }}
          />
        </div>
      )}

      <Button type="submit" disabled={busy || name.trim() === '' || amount.trim() === ''}>
        Add a loan
      </Button>

      {problem !== null && (
        <div className="w-full">
          <Problem>{problem}</Problem>
        </div>
      )}
    </form>
  );
}

export type { PlanListing };

import { formatMoney, type Money } from '../../lib/money.ts';
import type { WeekAhead } from './calendarView.ts';

/**
 * The next seven days at a glance, over the agenda (the CalendarSummaryReminders board): what is to pay, what is expected, how much is
 * overdue, and expected less to pay in the household's own currency. Another currency is listed apart and never added (CAL-I5). It is the
 * screen's one lifted surface, and follows Mine or Household and the chip chosen.
 */
export function WeekStrip({ week, privacy, partial }: { week: WeekAhead; privacy: boolean; partial: boolean }) {
  const figure = (amount: Money) => formatMoney(amount, { privacy });
  const apart = [
    ...week.toPay.others.map((amount) => `to pay ${figure(amount)}`),
    ...week.expected.others.map((amount) => `expected ${figure(amount)}`),
  ];
  const sides = [
    ['To pay', week.toPay],
    ['Expected', week.expected],
  ] as const;
  return (
    <section className="card card-lift" aria-label="Next 7 days">
      <span className="label">Next 7 days</span>
      <dl className="mt-2 grid gap-x-2 gap-y-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 5.5rem), 1fr))' }}>
        {sides.map(([word, side]) => (
          <div key={word}>
            <dt className="label">
              {word} · {side.count}
            </dt>
            <dd className="stat-card-value tabular-nums">{figure(side.base)}</dd>
          </div>
        ))}
        <div>
          <dt className="label">Overdue</dt>
          <dd className="stat-card-value tabular-nums">{week.overdue}</dd>
        </div>
      </dl>
      <p className="note mt-2.5 border-t pt-2.5" style={{ borderColor: 'var(--line)' }}>
        Net expected{' '}
        <strong className="tabular-nums">
          {week.net.minor > 0n && !privacy ? '+' : ''}
          {figure(week.net)}
        </strong>
        {apart.length > 0 && ` · not added in: ${apart.join(', ')}`}
      </p>
      {week.withoutAmount > 0 && (
        <p className="note mt-1">{week.withoutAmount === 1 ? '1 of these has no amount recorded, so the totals leave it out.' : `${String(week.withoutAmount)} of these have no amount recorded, so the totals leave them out.`}</p>
      )}
      {partial && <p className="note mt-1">Some dates could not be read, so these may be short.</p>}
    </section>
  );
}

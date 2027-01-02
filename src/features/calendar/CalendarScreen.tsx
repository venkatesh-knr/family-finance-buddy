import { useMemo, useState } from 'react';
import { ScopeSwitch, useScope } from '../../app/scope.tsx';
import { hashFor } from '../../app/route.ts';
import { calendarEvents, defaultWindow, type CalendarEvent } from '../../domain/calendar.ts';
import { addDays, formatShortDate } from '../../lib/dates.ts';
import { Loading, Problem } from '../../ui/primitives.tsx';
import { agenda, filterLine, inScope, KIND_FILTERS, monthsText, nothingDue, weekAhead, weekdayName, type KindFilter } from './calendarView.ts';
import { EventRow } from './EventRow.tsx';
import { ALL_SOURCES, useCalendar } from './useCalendar.ts';
import { WeekStrip } from './WeekStrip.tsx';

/** How far past the window the screen looks to know whether there is anything later, and whether the household has any dated record at all. */
const FAR_DAYS = 3660;

/** The months one press of Show more adds. */
const STEP_MONTHS = 3;

/**
 * Calendar: what falls due, and when (docs/design/calendar.md; docs/design/vibrant-canvas.html, Calendar to CalendarLargeText).
 *
 * An agenda and not a month grid. The days that have events, soonest first, under Overdue, This week, Later this month and each month,
 * each day a soft panel of its events and each event a row that opens its record. The rest of this month and the next two, with Show more
 * for the next three. A view: every event is worked out from a record on the day it is read (CAL-I1), and no day has a total, since a day
 * with a rupee and a dollar event has two amounts and nothing adds them (CAL-I5).
 *
 * Mine and Household is the switch the Overview and Holdings share. The calendar reads through the repository, so a member's private
 * record is not on another member's calendar whichever way the switch is set (CAL-I4).
 */
export function CalendarScreen({ privacy, householdId }: { privacy: boolean; householdId: string | null }) {
  const data = useCalendar(householdId);
  const { scope } = useScope();
  const [filter, setFilter] = useState<KindFilter>('all');
  // Months beyond the first three, in steps of three.
  const [extra, setExtra] = useState(0);
  const { today } = data;

  const memberCount = data.members.filter((member) => !member.isArchived).length;
  const mineOnly = scope === 'mine' && memberCount > 1;
  const span = useMemo(() => defaultWindow(today, extra), [today, extra]);

  /** Every event the viewer may see, a long way ahead, whichever way the switch is set: whether the household has any dated record at all. */
  const everything = useMemo<readonly CalendarEvent[]>(() => {
    if (data.loading || data.viewerMemberId === null) return [];
    return calendarEvents({
      today,
      from: today,
      to: addDays(today, FAR_DAYS),
      sources: data.sources,
      viewer: { memberId: data.viewerMemberId },
    });
  }, [data.loading, data.viewerMemberId, data.sources, today]);

  const all = useMemo(() => inScope(everything, mineOnly, data.viewerMemberId), [everything, mineOnly, data.viewerMemberId]);

  const inWindow = useMemo(() => all.filter((event) => event.overdue || event.day <= span.to), [all, span.to]);
  const shown = useMemo(() => (filter === 'all' ? inWindow : inWindow.filter((event) => event.kind === filter)), [inWindow, filter]);
  const hidden = inWindow.length - shown.length;
  const sections = useMemo(() => agenda(shown, today), [shown, today]);
  // What is later, of the kind chosen: a filter that has nothing later does not offer more of it.
  const later = all.some((event) => !event.overdue && event.day > span.to && (filter === 'all' || event.kind === filter));
  const nothingRead = data.unread.length >= ALL_SOURCES.length;

  const months = 3 + extra;
  const nextFirst = addDays(span.to, 1);

  if (householdId === null || data.loading) {
    return <Loading className="px-4.5 py-4.5" />;
  }

  // No dated record anywhere in the household, in either scope: a household with records and a member with none of their own is not this.
  const noRecords = everything.length === 0 && data.unread.length === 0;
  const line = filterLine(filter, hidden);
  const filterOnly = KIND_FILTERS.find((entry) => entry.id === filter)?.only ?? '';

  return (
    <div className="cal-page" data-testid="calendar">
      {/* On a phone the app's own bar names the screen and goes back; from a tablet up this is the head of the page. */}
      <div className="hidden sm:block">
        <a className="quiet-button" href={hashFor('more')}>
          ‹ More
        </a>
        <h1 className="mt-1 text-[1.5rem] font-semibold">Calendar</h1>
        <p className="note">What falls due, soonest first</p>
      </div>

      {data.unread.length > 0 && (
        <Problem>
          {`The dates of your ${new Intl.ListFormat('en', { type: 'conjunction' }).format(data.unread)} could not be read, so they are not shown here. Reload to try again.`}
        </Problem>
      )}

      <div className="cal-tools">
        <div className="cal-today">
          <span className="cal-today-text">
            Today is {weekdayName(today)} {formatShortDate(today)}
          </span>
          <ScopeSwitch members={memberCount} label="Whose events" />
        </div>
        {!noRecords && !nothingRead && <WeekStrip week={weekAhead(shown, data.baseCurrency)} privacy={privacy} partial={data.unread.length > 0} />}
        {!noRecords && (
          <div className="qa-chips cal-chips" role="group" aria-label="Show">
            {KIND_FILTERS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="qa-chip"
                aria-pressed={filter === entry.id}
                onClick={() => {
                  setFilter(entry.id);
                }}
              >
                {entry.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {noRecords ? (
        <section className="card" aria-label="Nothing due">
          <p className="cal-empty-head">{nothingDue(3)}</p>
          <p className="note mt-2">
            Events come from records that carry a date: a policy with a renewal date, a deposit or a bond, a recurring payment or money you expect, and a card statement
            you import. Add one and its dates appear here.
          </p>
        </section>
      ) : (
        <>
          {line !== null && (
            <p className="cal-filter-line" role="status">
              {line}
            </p>
          )}

          {sections.length === 0 && !nothingRead && (
            <section className="card" aria-label="Nothing due">
              <p className="cal-empty-head">{filter === 'all' ? nothingDue(months, data.unread.length > 0) : `No ${filterOnly} in the next ${String(months)} months.`}</p>
              {later && <p className="note mt-2">Later dates are under Show more.</p>}
            </section>
          )}

          {sections.map((section) => (
            <section key={section.id} className="cal-section" aria-labelledby={`cal-${section.id}`}>
              <h2 className="cal-heading" id={`cal-${section.id}`}>
                {section.heading}
                {section.note !== null && <span className="cal-heading-note"> {section.note}</span>}
              </h2>
              {section.days.map((panel) => (
                <section key={panel.day} className="card cal-day" aria-label={panel.title}>
                  <h3 className="cal-day-title">{panel.title}</h3>
                  {panel.events.map((event) => (
                    <EventRow key={`${event.source.kind}-${event.source.id}-${event.day}-${event.kind}`} event={event} privacy={privacy} bondIds={data.bondIds} retirementIds={data.retirementIds} />
                  ))}
                </section>
              ))}
            </section>
          ))}

          {later && (
            <button
              type="button"
              className="cal-more"
              onClick={() => {
                setExtra((was) => was + STEP_MONTHS);
              }}
            >
              Show more: {monthsText(nextFirst, STEP_MONTHS)}
            </button>
          )}
        </>
      )}
    </div>
  );
}

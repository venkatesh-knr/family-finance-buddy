import { useMemo } from 'react';
import { useScope } from '../../app/scope.tsx';
import { hashFor } from '../../app/route.ts';
import { calendarEvents, defaultWindow } from '../../domain/calendar.ts';
import { Problem } from '../../ui/primitives.tsx';
import { comingUp, inScope, nothingDue } from './calendarView.ts';
import { EventRow } from './EventRow.tsx';
import { useCalendar } from './useCalendar.ts';

/**
 * Coming up, on the Overview: the next five events, overdue first, in a soft panel above Needs attention, with See all to the Calendar
 * (docs/design/calendar.md section 9, question 1; docs/design/vibrant-canvas.html, OverviewComingUp). The same rows as the Calendar's agenda, and
 * read the same way, so the two say one thing; it follows the Mine and Household switch above it.
 *
 * It draws nothing while it reads, and nothing for a household with no dated record at all: a panel that says so on the screen a person opens every
 * day is noise, and the Calendar says it for the person who goes looking.
 */
export function ComingUp({ privacy, householdId }: { privacy: boolean; householdId: string | null }) {
  const data = useCalendar(householdId);
  const { scope } = useScope();
  const { today } = data;
  const mineOnly = scope === 'mine' && data.members.filter((member) => !member.isArchived).length > 1;

  const everything = useMemo(() => {
    if (data.loading || data.viewerMemberId === null) return [];
    return calendarEvents({ today, from: today, to: defaultWindow(today).to, sources: data.sources, viewer: { memberId: data.viewerMemberId } });
  }, [data.loading, data.viewerMemberId, data.sources, today]);
  const next = useMemo(() => comingUp(inScope(everything, mineOnly, data.viewerMemberId), defaultWindow(today).to), [everything, mineOnly, data.viewerMemberId, today]);

  // Its space is held while it reads, so Needs attention does not jump down when the records arrive. A household with no dated record then loses the panel.
  if (data.loading) {
    return (
      <section className="card coming-up" aria-label="Coming up">
        <h2 className="coming-title">Coming up</h2>
        <p className="note">Loading…</p>
      </section>
    );
  }
  const { fixedIncome, policies, expenseRules, incomeRules, cardDues, loans, schemes } = data.sources;
  const hasRecords = fixedIncome.length + policies.length + expenseRules.length + incomeRules.length + cardDues.length + loans.length + schemes.length > 0;
  if (!hasRecords && data.unread.length === 0) return null;

  return (
    <section className="card coming-up" aria-label="Coming up">
      <div className="coming-head">
        <h2 className="coming-title">Coming up</h2>
        <a className="coming-all" href={hashFor('calendar')}>
          See all
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </a>
      </div>
      {data.unread.length > 0 && (
        <Problem>{`The dates of your ${new Intl.ListFormat('en', { type: 'conjunction' }).format(data.unread)} could not be read, so they are not shown here.`}</Problem>
      )}
      {next.length === 0 && data.unread.length === 0 ? (
        <p className="note">{mineOnly ? nothingDue(3).replace('Nothing is due', 'Nothing of yours is due') : nothingDue(3)}</p>
      ) : (
        next.map((event) => <EventRow key={`${event.source.kind}-${event.source.id}-${event.day}-${event.kind}`} event={event} privacy={privacy} bondIds={data.bondIds} retirementIds={data.retirementIds} />)
      )}
    </section>
  );
}

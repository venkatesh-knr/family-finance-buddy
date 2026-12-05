import type { CalendarEvent } from '../../domain/calendar.ts';
import { formatMoney } from '../../lib/money.ts';
import { hashFor } from '../../app/route.ts';
import { AssetTile } from '../../ui/AssetTile.tsx';
import { eventTile, kindWord, sourceScreen, whenPhrase } from './calendarView.ts';

/**
 * One event: a tile, what it is called, its figure in full, what kind it is in words, and how far away it is
 * (docs/design/calendar.md section 6; the Calendar boards). The whole row is the link, at least 44px tall, and opens the record the
 * event came from. The Overview's *Coming up* draws the same row, so the two say one thing.
 *
 * An event whose day has passed says *Check:* and how long ago with the notice mark, in the words and the ring of
 * `docs/design/icons.md` section 8: it is something to act on and not an error, and the mark is never alone.
 */
export function EventRow({ event, privacy, bondIds, retirementIds }: { event: CalendarEvent; privacy: boolean; bondIds: ReadonlySet<string>; retirementIds: ReadonlySet<string> }) {
  const target = sourceScreen(event);
  const when = whenPhrase(event.daysAway);
  // A deposit that renews itself has no term the bank has made, so its date is an assumption and says so.
  const word = event.projected === true ? `${kindWord(event)} (renewal assumed)` : kindWord(event);
  return (
    <a className="cal-row" href={hashFor(target.screen, target.filters)}>
      <AssetTile kind={eventTile(event, bondIds.has(event.source.id), retirementIds.has(event.source.id))} compact />
      <span className="cal-text">
        <span className="cal-line">
          <span className="cal-title">{event.title}</span>
          {event.amount !== null && <span className="cal-amount tabular-nums">{formatMoney(event.amount, { privacy, alwaysShowMinorUnits: true })}</span>}
        </span>
        <span className="cal-line cal-line-sub">
          <span className="cal-kind">{word}</span>
          {event.overdue ? (
            <span className="cal-check">
              <span className="notice-mark" aria-hidden="true">
                !
              </span>
              <span>
                <b>Check:</b> {when}
              </span>
            </span>
          ) : (
            <span className="cal-when">{when}</span>
          )}
        </span>
      </span>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="cal-chevron"
      >
        <path d="m9 18 6-6-6-6" />
      </svg>
    </a>
  );
}

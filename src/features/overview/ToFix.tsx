import { useMemo } from 'react';
import { hashFor } from '../../app/route.ts';
import { firstTwoAndCount, toFixList, type FixItem } from '../../domain/toFix.ts';
import type { FixFacts } from '../../domain/toFix.ts';
import { Button, Card, Loading, Problem } from '../../ui/primitives.tsx';
import { useFixSnoozes } from './useFixSnoozes.ts';

/**
 * To fix (docs/roadmap.md slice 4.8; the OverviewDailyUse board, phones 1 and 3).
 *
 * What makes a figure less sure than it looks, each with what it costs, one thing to do and a week's snooze that is the viewer's own. On Overview
 * it is the first two and a count with See all; on its own view (`#/overview?view=to-fix`) it is the whole list. The list is a pure function of the
 * facts and the snoozes (`src/domain/toFix.ts`); this draws it. A snooze hides an item from the person who put it off and from nobody else, and
 * no figure depends on it.
 */

function Row({ item, onSnooze }: { item: FixItem; onSnooze: (key: string) => void }) {
  return (
    <li className="flex flex-col gap-1 border-b py-3 last:border-b-0" style={{ borderColor: 'var(--hairline)' }}>
      <h3 className="text-body font-medium">{item.headline}</h3>
      <p className="note">{item.detail}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        <a className="coming-all" href={hashFor(item.action.screen)}>
          {item.action.label}
        </a>
        <Button
          variant="quiet"
          type="button"
          onClick={() => {
            onSnooze(item.key);
          }}
        >
          Snooze a week
        </Button>
      </div>
    </li>
  );
}

function useToFix(facts: FixFacts) {
  const { snoozes, failed, snooze } = useFixSnoozes();
  const list = useMemo(() => toFixList(facts, snoozes, new Date()), [facts, snoozes]);
  return { ...list, failed, snooze };
}

/** On Overview: the first two and how many more, above Needs attention. Draws nothing when there is nothing to fix. */
export function ToFixCard({ facts }: { facts: FixFacts }) {
  const { items, failed, snooze } = useToFix(facts);
  if (items.length === 0 && !failed) return null;
  const { shown, more } = firstTwoAndCount(items);
  return (
    <Card
      title="To fix"
      aside={
        items.length > 0 ? (
          <a className="coming-all" href={hashFor('overview', { view: 'to-fix' })}>
            {more > 0 ? `See all ${String(items.length)}` : 'Open'}
          </a>
        ) : undefined
      }
    >
      {failed && <Problem>Your snoozes could not be read or saved, so everything is shown.</Problem>}
      <ul className="flex flex-col">
        {shown.map((item) => (
          <Row key={item.key} item={item} onSnooze={(key) => void snooze(key)} />
        ))}
      </ul>
      {more > 0 && <p className="note">and {String(more)} more.</p>}
    </Card>
  );
}

/** The whole list, with how many are put off and a way back. */
export function ToFixView({ facts, loading }: { facts: FixFacts; loading: boolean }) {
  const { items, snoozed, failed, snooze } = useToFix(facts);
  return (
    <section className="flex flex-col gap-3" aria-label="To fix">
      <a className="coming-all" href={hashFor('overview')}>
        Overview
      </a>
      <Card title="To fix">
        {failed && <Problem>Your snoozes could not be read or saved, so everything is shown.</Problem>}
        {loading ? (
          <Loading />
        ) : items.length === 0 ? (
          <p className="note">
            {snoozed > 0
              ? `Nothing to fix now. ${String(snoozed)} put off for a week.`
              : 'Nothing to fix. Every figure here rests on what has been read and recorded.'}
          </p>
        ) : (
          <>
            <p className="note">
              {String(items.length)} {items.length === 1 ? 'thing makes' : 'things make'} figures less sure.
              {snoozed > 0 && ` ${String(snoozed)} put off for a week.`}
            </p>
            <ul className="flex flex-col">
              {items.map((item) => (
                <Row key={item.key} item={item} onSnooze={(key) => void snooze(key)} />
              ))}
            </ul>
          </>
        )}
      </Card>
    </section>
  );
}

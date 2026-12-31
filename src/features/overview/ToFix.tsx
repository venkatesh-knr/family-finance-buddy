import { useMemo } from 'react';
import { hashFor } from '../../app/route.ts';
import { firstTwoAndCount, toFixList, type FixItem } from '../../domain/toFix.ts';
import type { FixFacts } from '../../domain/toFix.ts';
import { Card, Loading, Problem } from '../../ui/primitives.tsx';
import { useFixSnoozes } from './useFixSnoozes.ts';

/**
 * To fix (docs/roadmap.md slice 4.8; the OverviewDailyUse board, phones 1 and 3).
 *
 * What makes a figure less sure than it looks, each with what it costs, one thing to do and a week's snooze that is the viewer's own. On Overview
 * it is the first two and a count with See all; on its own view (`#/overview?view=to-fix`) it is the whole list. The list is a pure function of the
 * facts and the snoozes (`src/domain/toFix.ts`); this draws it. A snooze hides an item from the person who put it off and from nobody else, and
 * no figure depends on it.
 */

function Row({ item, onSnooze, canSnooze }: { item: FixItem; onSnooze: (key: string) => void; canSnooze: boolean }) {
  return (
    <li className="flex flex-col gap-1 border-b py-3 last:border-b-0" style={{ borderColor: 'var(--hairline)' }}>
      <h3 className="font-sans text-body font-semibold">{item.headline}</h3>
      <p className="note">{item.detail}</p>
      <div className="flex flex-wrap items-center gap-x-4">
        <a className="coming-all" href={hashFor(item.action.screen)}>
          {item.action.label}
        </a>
        <button
          type="button"
          className="min-h-11 text-caption underline-offset-2 hover:underline focus-visible:underline disabled:opacity-60"
          style={{ color: 'var(--ink-2)' }}
          disabled={!canSnooze}
          onClick={() => {
            onSnooze(item.key);
          }}
        >
          Snooze a week
        </button>
      </div>
    </li>
  );
}

function useToFix(facts: FixFacts) {
  const { snoozes, ready, readFailed, saveFailed, snooze } = useFixSnoozes();
  const list = useMemo(() => toFixList(facts, snoozes, new Date()), [facts, snoozes]);
  return { ...list, ready, readFailed, saveFailed, snooze };
}

/** Said apart, since what a person can do about each is different: a read that failed means nothing can be put off, a save that failed means that one was not. */
function SnoozeProblems({ readFailed, saveFailed }: { readFailed: boolean; saveFailed: boolean }) {
  return (
    <>
      {readFailed && <Problem>Your snoozes could not be read, so everything is shown and nothing can be put off for now.</Problem>}
      {saveFailed && <Problem>That could not be put off. It is still on the list; try again.</Problem>}
    </>
  );
}

/** On Overview: the first two and how many more, above Needs attention. Draws nothing when there is nothing to fix. */
export function ToFixCard({ facts, unreadable }: { facts: FixFacts; unreadable: boolean }) {
  const { items, ready, readFailed, saveFailed, snooze } = useToFix(facts);
  // A card with nothing to fix draws nothing, even when the snoozes could not be read: no figure depends on them. A month or card read that failed is
  // said, since the list is then unknown and not empty.
  if (items.length === 0 && !unreadable) return null;
  const { shown, more } = firstTwoAndCount(items);
  return (
    <Card
      title="To fix"
      aside={
        <a className="coming-all" href={hashFor('overview', { view: 'to-fix' })}>
          {more > 0 ? `See all ${String(items.length)}` : 'Open'}
        </a>
      }
    >
      <SnoozeProblems readFailed={readFailed} saveFailed={saveFailed} />
      {unreadable && <Problem>The month and card statements could not be read, so this list may be missing items. Reload to try again.</Problem>}
      <ul className="flex flex-col">
        {shown.map((item) => (
          <Row key={item.key} item={item} canSnooze={ready} onSnooze={(key) => void snooze(key)} />
        ))}
      </ul>
      {more > 0 && <p className="note">and {String(more)} more.</p>}
    </Card>
  );
}

/** The whole list, with how many are put off and a way back. */
/**
 * `unreadable` is a read of what the list is made of that failed: the list is then not empty, it is unknown, and it says so. `looked` says which kinds
 * were checked, so that an empty list never claims more than that.
 */
export function ToFixView({
  facts,
  loading,
  unreadable,
  looked,
}: {
  facts: FixFacts;
  loading: boolean;
  unreadable: boolean;
  looked: { readonly month: boolean; readonly cards: boolean };
}) {
  const checked = ['old prices', 'policy renewal dates', ...(looked.month ? ['last month’s close'] : []), ...(looked.cards ? ['card statements'] : [])];
  const { items, snoozed, ready, readFailed, saveFailed, snooze } = useToFix(facts);
  return (
    <section className="flex flex-col gap-3" aria-label="To fix">
      <a className="coming-all" href={hashFor('overview')}>
        Overview
      </a>
      <Card title="To fix">
        <SnoozeProblems readFailed={readFailed} saveFailed={saveFailed} />
        {unreadable && <Problem>Some of what this list is made of could not be read, so it may be missing items. Reload to try again.</Problem>}
        {loading ? (
          <Loading />
        ) : items.length === 0 ? (
          <p className="note">
            {snoozed > 0
              ? `Nothing to fix now. ${String(snoozed)} put off for a week.`
              : `Nothing to fix among ${checked.slice(0, -1).join(', ')} and ${checked[checked.length - 1] ?? ''}.`}
          </p>
        ) : (
          <>
            <p className="note">
              {String(items.length)} {items.length === 1 ? 'thing makes' : 'things make'} figures less sure.
              {snoozed > 0 && ` ${String(snoozed)} put off for a week.`}
            </p>
            <ul className="flex flex-col">
              {items.map((item) => (
                <Row key={item.key} item={item} canSnooze={ready} onSnooze={(key) => void snooze(key)} />
              ))}
            </ul>
          </>
        )}
      </Card>
    </section>
  );
}

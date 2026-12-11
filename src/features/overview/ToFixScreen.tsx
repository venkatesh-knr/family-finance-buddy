import { useMemo } from 'react';
import { useScope } from '../../app/scope.tsx';
import { ToFixView } from './ToFix.tsx';
import { toFixFacts } from './toFixFacts.ts';
import { useOverviewData } from './useOverviewData.ts';

/**
 * The whole To fix list, at `#/overview?view=to-fix` (docs/roadmap.md slice 4.8). It reads what Overview reads and nothing more, so the two cannot
 * disagree about what is wrong; it is a view of Overview and not a screen of its own, which is why it has no entry in the navigation.
 */
export function ToFixScreen({ householdId, displayCurrency }: { householdId: string | null; displayCurrency: string }) {
  const { scope } = useScope();
  const { loading, listing, problem, plansFailed, staleness, holdingName, planListing, today } = useOverviewData({ householdId, displayCurrency, scope });
  const facts = useMemo(
    () => toFixFacts({ today, stale: staleness.stale, holdingName, policies: planListing?.policies ?? [] }),
    [today, staleness.stale, holdingName, planListing],
  );
  return <ToFixView facts={facts} loading={loading && listing === null} unreadable={problem !== null || plansFailed} />;
}

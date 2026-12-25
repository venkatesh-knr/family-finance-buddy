/**
 * "A recovery code was used for Asha on 22 Dec 2026" at the top of Overview (docs/design/recovery.md, Who sees a use), made from the audit row
 * (RC-I12). The person it is about cannot dismiss it; an owner can, on their own device, and it lapses after seven days (RC-I10).
 */

import { useEffect, useState } from 'react';
import { RECOVERY_NOTICE_DAYS, recoveryNotices, type RecoveryUse } from '../../domain/recoveryFlow.ts';
import { formatIsoDate, istCalendarDate } from '../../lib/dates.ts';
import { listRecoveryUses } from '../../repo/recovery.ts';
import { Notice } from '../../ui/primitives.tsx';
import { dismissNotice, dismissedNotices } from '../recovery/marks.ts';

export function RecoveryNotices({
  householdId,
  viewerMemberId,
  isOwner,
  nameOf,
}: {
  householdId: string;
  viewerMemberId: string;
  isOwner: boolean;
  nameOf: (memberId: string) => string;
}) {
  const [uses, setUses] = useState<readonly RecoveryUse[]>([]);
  const [dismissed, setDismissed] = useState<ReadonlySet<string>>(dismissedNotices);

  useEffect(() => {
    let cancelled = false;
    const since = new Date(Date.now() - RECOVERY_NOTICE_DAYS * 24 * 60 * 60 * 1000).toISOString();
    void listRecoveryUses(householdId, since).then(
      (read) => {
        if (!cancelled) setUses(read);
      },
      // The audit log still holds it and Profile still lists it; a failed read draws no notice.
      () => {
        if (!cancelled) setUses([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [householdId]);

  const notices = recoveryNotices(uses, { memberId: viewerMemberId, isOwner }, dismissed, new Date());
  return (
    <>
      {notices.map((notice) => (
        <div key={notice.id} role="status">
          <Notice>
            A recovery code was used for {notice.mine ? 'you' : nameOf(notice.memberId)} on {formatIsoDate(istCalendarDate(new Date(notice.at)))}.
            {notice.mine && ' If this was not you, change your password and tell an owner.'}
          </Notice>
          {notice.dismissible && (
            <button
              type="button"
              className="note mt-1 underline"
              onClick={() => {
                dismissNotice(notice.id);
                setDismissed(dismissedNotices());
              }}
            >
              Dismiss
            </button>
          )}
        </div>
      ))}
    </>
  );
}

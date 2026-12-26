/**
 * Recovery codes under Profile › Sign-in (vibrant-canvas.html, RecoveryCodes, phone 2): how many are left, when they were made, and making new ones.
 * Never the codes (RC-I4).
 */

import { useEffect, useState } from 'react';
import { recoveryReminderDue, type RecoveryCodeRow } from '../../domain/recoveryCode.ts';
import { newestSet } from '../../domain/recoveryFlow.ts';
import { formatIsoDate, istCalendarDate } from '../../lib/dates.ts';
import { listRecoveryCodes } from '../../repo/recovery.ts';
import { Button, Notice } from '../../ui/primitives.tsx';
import { dismissReminder, reminderDismissedFor } from '../recovery/marks.ts';
import { useShowNewRecoveryCodes } from '../recovery/RecoveryGate.tsx';
import { FreshCodeForm } from './FreshCodeForm.tsx';

export function RecoveryCodesRow() {
  // undefined while reading; null when it could not be read.
  const [rows, setRows] = useState<readonly RecoveryCodeRow[] | null | undefined>(undefined);
  const [asking, setAsking] = useState(false);
  // Set once the form has been cancelled, so that the focus returns to the button that opened it.
  const [cancelled, setCancelled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const showNewCodes = useShowNewRecoveryCodes();

  useEffect(() => {
    let cancelled = false;
    void listRecoveryCodes().then(
      (read) => {
        if (!cancelled) setRows(read);
      },
      () => {
        if (!cancelled) setRows(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const set = rows == null ? null : newestSet(rows);
  const due = rows != null && set !== null && recoveryReminderDue(rows, new Date()) && !dismissed && !reminderDismissedFor(set.madeAt);

  return (
    <>
      <div className="setrow">
        <span className="setrow-text">
          <span className="sk">Recovery codes</span>
          {set !== null && (
            <span className="sd">
              Made {formatIsoDate(istCalendarDate(new Date(set.madeAt)))} · {set.used} used
            </span>
          )}
        </span>
        <span className="sv">
          {rows === undefined ? '' : rows === null ? 'Could not be read' : set === null ? 'None yet' : `${String(set.left)} of ${String(set.total)} left`}
        </span>
      </div>

      {rows != null && (
        <div className="setpanel">
          {!asking ? (
            <Button
              autoFocus={cancelled}
              type="button"
              variant="quiet"
              onClick={() => {
                setAsking(true);
              }}
            >
              {set === null ? 'Make codes' : 'Make new codes'}
            </Button>
          ) : (
            // A fresh code first: whoever makes a new set can get in with it.
            <FreshCodeForm
              hint={set === null ? 'From your authenticator app, to confirm it is you.' : 'From your authenticator app. Your earlier codes stop working.'}
              submitLabel="Show new codes"
              onConfirmed={() => {
                showNewCodes();
                return Promise.resolve();
              }}
              onCancel={() => {
                setAsking(false);
                setCancelled(true);
              }}
            />
          )}
        </div>
      )}

      {due && (
        <div className="setpanel">
          <Notice>Your codes are over a year old. Make new ones and keep the new paper.</Notice>
          <button
            type="button"
            className="note mt-2 underline"
            onClick={() => {
              dismissReminder(set.madeAt);
              setDismissed(true);
            }}
          >
            Dismiss
          </button>
        </div>
      )}
    </>
  );
}

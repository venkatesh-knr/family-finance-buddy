/**
 * Sign out of all other devices, under Profile › Sign-in (vibrant-canvas.html, RecoveryCodes, phone 2; docs/design/recovery.md). The answer to
 * "I lost a phone" and to "someone else is signed in". This device stays signed in. A device already open keeps its access until its token runs
 * out, at most an hour, and the screen says so.
 */

import { useState } from 'react';
import { signOutOtherDevices } from '../../repo/auth.ts';
import { Button, Notice } from '../../ui/primitives.tsx';
import { FreshCodeForm } from './FreshCodeForm.tsx';

export function OtherDevicesRow() {
  const [state, setState] = useState<'idle' | 'asking' | 'cancelled' | 'done'>('idle');

  return (
    // One block with one line above it: the name, what it does and the button belong together.
    <div className="setpanel">
      <p style={{ color: 'var(--ink)' }}>Other devices</p>
      <p className="note mb-3">Lost a phone, or think someone else is signed in? This signs out everywhere except here.</p>
      {state === 'asking' ? (
        <FreshCodeForm
          hint="From your authenticator app, to confirm it is you."
          submitLabel="Sign them out"
          onConfirmed={async () => {
            await signOutOtherDevices();
            setState('done');
          }}
          onCancel={() => {
            setState('cancelled');
          }}
        />
      ) : (
        <>
          {state === 'done' && (
            <div className="mb-3" role="status">
              <Notice>Signed out everywhere except here. A device that was already open can stay in for up to an hour.</Notice>
            </div>
          )}
          <Button
            // Back from the form, the focus returns to the button that opened it.
            autoFocus={state !== 'idle'}
            type="button"
            variant="quiet"
            onClick={() => {
              setState('asking');
            }}
          >
            Sign out of all other devices
          </Button>
        </>
      )}
    </div>
  );
}

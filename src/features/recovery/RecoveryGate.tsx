/**
 * What stands between signing in and the app when a set of recovery codes is owed (docs/design/recovery.md), and the one way Profile asks for a new one.
 *
 * It reads nothing on an ordinary open. Only when the authenticator code has just been given, or a set shown here was never ticked as kept, does it
 * look; and if it cannot look, the app opens.
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { recoveryCodesLeft } from '../../domain/recoveryCode.ts';
import { shouldOfferRecoveryCodes } from '../../domain/recoveryFlow.ts';
import { listRecoveryCodes } from '../../repo/recovery.ts';
import { Loading } from '../../ui/primitives.tsx';
import { isUnconfirmed, markSecondFactorPassed, secondFactorJustPassed } from './marks.ts';
import { RecoveryCodesScreen } from './RecoveryCodesScreen.tsx';

type View = 'checking' | 'offer' | 'new' | 'app';

const NewCodes = createContext<() => void>(() => {});

/** Show a new set of codes, full screen. Ask for a fresh authenticator code before calling it. */
export function useShowNewRecoveryCodes(): () => void {
  return useContext(NewCodes);
}

export function RecoveryGate({ email, children }: { email: string | null; children: ReactNode }) {
  const [view, setView] = useState<View>(() => (secondFactorJustPassed() || isUnconfirmed(email) ? 'checking' : 'app'));

  useEffect(() => {
    if (view !== 'checking') return;
    let cancelled = false;
    void listRecoveryCodes()
      .then(recoveryCodesLeft, () => null)
      .then((left) => {
        if (cancelled) return;
        const offer = shouldOfferRecoveryCodes({
          unconfirmed: isUnconfirmed(email),
          justPassedSecondFactor: secondFactorJustPassed(),
          left,
        });
        markSecondFactorPassed(false);
        setView(offer ? 'offer' : 'app');
      });
    return () => {
      cancelled = true;
    };
  }, [view, email]);

  if (view === 'checking') return <Loading className="px-[var(--gutter)] py-11" />;
  if (view === 'offer' || view === 'new') {
    return (
      <RecoveryCodesScreen
        email={email}
        lastStep={view === 'offer'}
        onDone={() => {
          setView('app');
        }}
      />
    );
  }
  return <NewCodes.Provider value={() => { setView('new'); }}>{children}</NewCodes.Provider>;
}

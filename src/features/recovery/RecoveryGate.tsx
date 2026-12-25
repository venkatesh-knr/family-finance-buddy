/**
 * What stands between signing in and the app when a set of recovery codes is owed (docs/design/recovery.md), and the one way Profile asks for a new one.
 *
 * It reads nothing on an ordinary open. Only when the authenticator code has just been given, or a set shown here was never ticked as kept, does it
 * look; and if it cannot look, the app opens.
 */

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { newestSet, shouldOfferRecoveryCodes } from '../../domain/recoveryFlow.ts';
import { listRecoveryCodes } from '../../repo/recovery.ts';
import { Loading } from '../../ui/primitives.tsx';
import { clearUnconfirmed, markSecondFactorPassed, secondFactorJustPassed, unconfirmedSet } from './marks.ts';
import { RecoveryCodesScreen } from './RecoveryCodesScreen.tsx';

/** `first` is the last step of signing in; `replacing` and `new` both take the place of codes the person may already hold. */
type View = 'checking' | 'first' | 'replacing' | 'new' | 'app';

const NewCodes = createContext<() => void>(() => {});

/** Show a new set of codes, full screen. Ask for a fresh authenticator code before calling it. */
export function useShowNewRecoveryCodes(): () => void {
  return useContext(NewCodes);
}

export function RecoveryGate({ email, children }: { email: string | null; children: ReactNode }) {
  const [view, setView] = useState<View>(() => (secondFactorJustPassed() || unconfirmedSet(email) !== null ? 'checking' : 'app'));

  useEffect(() => {
    if (view !== 'checking') return;
    let cancelled = false;
    void listRecoveryCodes()
      .catch(() => null)
      .then((rows) => {
        if (cancelled) return;
        const owed = unconfirmedSet(email);
        const offer = shouldOfferRecoveryCodes({ unconfirmedSet: owed, justPassedSecondFactor: secondFactorJustPassed(), rows });
        const left = rows === null ? 0 : (newestSet(rows)?.left ?? 0);
        // A tick owed for a set that has since been replaced is owed for nothing.
        if (rows !== null && !offer) clearUnconfirmed();
        markSecondFactorPassed(false);
        setView(!offer ? 'app' : left > 0 ? 'replacing' : 'first');
      });
    return () => {
      cancelled = true;
    };
  }, [view, email]);

  if (view === 'checking') return <Loading className="px-[var(--gutter)] py-11" />;
  if (view === 'first' || view === 'replacing' || view === 'new') {
    return (
      <RecoveryCodesScreen
        email={email}
        replacing={view !== 'first'}
        onDone={() => {
          setView('app');
        }}
      />
    );
  }
  return <NewCodes.Provider value={() => { setView('new'); }}>{children}</NewCodes.Provider>;
}

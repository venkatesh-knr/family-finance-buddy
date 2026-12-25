/**
 * "Keep these recovery codes" (vibrant-canvas.html, RecoveryCodes, phone 1; docs/design/recovery.md): ten codes, once.
 *
 * Making the set is what retires the one before, so the screen makes it when it opens and never keeps it anywhere. It says this device owes the person
 * a tick until they give one, so a tab closed without it brings a new set the next time the app opens here, which retires this one.
 */

import { useCallback, useEffect, useState } from 'react';
import { formatRecoveryCode } from '../../domain/recoveryCode.ts';
import { recoveryFileText } from '../../domain/recoveryFlow.ts';
import { formatIsoDate, istCalendarDate } from '../../lib/dates.ts';
import { saveFile } from '../../lib/workbookFile.ts';
import { makeRecoveryCodes } from '../../repo/recovery.ts';
import { SignInLogo } from '../../ui/Logo.tsx';
import { Button, Card, Loading, Problem } from '../../ui/primitives.tsx';
import { clearUnconfirmed, markUnconfirmed } from './marks.ts';

/** One set per opening: React's development mode runs an effect twice, and the second set would retire the first while it was on screen. */
let making: Promise<readonly string[]> | null = null;

function makeOnce(): Promise<readonly string[]> {
  making ??= makeRecoveryCodes().finally(() => {
    making = null;
  });
  return making;
}

export function RecoveryCodesScreen({
  email,
  lastStep,
  onDone,
}: {
  email: string | null;
  /** True straight after signing in, where this is the last thing before the app. */
  lastStep: boolean;
  onDone: () => void;
}) {
  const [codes, setCodes] = useState<readonly string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [kept, setKept] = useState(false);

  const make = useCallback(() => {
    markUnconfirmed(email);
    setProblem(null);
    return makeOnce().then(
      (made) => {
        setCodes(made);
      },
      (error: unknown) => {
        setProblem(error instanceof Error ? error.message : 'The recovery codes could not be made.');
      },
    );
  }, [email]);

  useEffect(() => {
    void make();
  }, [make]);

  const download = () => {
    if (codes === null) return;
    const made = formatIsoDate(istCalendarDate(new Date()));
    saveFile(new TextEncoder().encode(recoveryFileText(codes, made)), 'famfinast-recovery-codes.txt', 'text/plain;charset=utf-8');
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col justify-center gap-4.5 px-[var(--gutter)] py-11">
      <div className="no-print">
        <SignInLogo />
      </div>
      <Card title="Keep these recovery codes">
        <div className="flex flex-col gap-3.5">
          <p className="note">{lastStep ? 'Shown once. Last step.' : 'Shown once. Your earlier codes no longer work.'}</p>
          <p className="text-caption">
            If you lose this phone, one of these lets you in instead of the six-digit code. Write them on paper and keep it away from the phone. Each
            works once.
          </p>

          {codes === null && problem === null && <Loading />}

          {problem !== null && (
            <>
              <Problem>{problem}</Problem>
              <Button type="button" onClick={() => void make()}>
                Try again
              </Button>
              <button type="button" className="note self-start underline" onClick={onDone}>
                Continue without codes
              </button>
            </>
          )}

          {codes !== null && (
            <>
              <ol className="codes-box" aria-label="Recovery codes">
                {codes.map((code, i) => (
                  <li key={code}>
                    <span className="codes-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <code>{formatRecoveryCode(code)}</code>
                  </li>
                ))}
              </ol>

              <div className="no-print flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  variant="quiet"
                  onClick={() => {
                    window.print();
                  }}
                >
                  Print
                </Button>
                <Button type="button" variant="quiet" onClick={download}>
                  Download
                </Button>
              </div>
              <p className="note no-print">A downloaded file stays on this phone: move it off, or delete it once printed.</p>

              <label className="no-print flex items-start gap-2.5 text-caption">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={kept}
                  onChange={(event) => {
                    setKept(event.target.checked);
                  }}
                />
                <span>I have kept these somewhere other than this phone</span>
              </label>
              <div className="no-print flex flex-col gap-1.5">
                <Button
                  type="button"
                  disabled={!kept}
                  onClick={() => {
                    clearUnconfirmed();
                    onDone();
                  }}
                >
                  Done
                </Button>
                {!kept && <p className="note text-center">Done turns on when the box is ticked</p>}
              </div>
            </>
          )}
        </div>
      </Card>
    </main>
  );
}

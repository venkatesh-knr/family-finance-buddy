/**
 * Using a recovery code at sign-in (vibrant-canvas.html, RecoveryUseCode; docs/design/recovery.md): the form, the pause after five wrong codes, and
 * what is said once one is accepted. The password has already been checked: a code stands in for the authenticator and for nothing else.
 *
 * The board's "Sign out of all other devices first" button is not here: removing the authenticator already ends the sessions, and there is no
 * authenticator yet to confirm with. The step is put in words, and the control is under Profile.
 */

import { useState, type ReactNode } from 'react';
import { codeProblem, triesLeftText } from '../../domain/recoveryFlow.ts';
import { RECOVERY_CODE_COUNT } from '../../domain/recoveryCode.ts';
import { RecoveryRefused, spendRecoveryCode } from '../../repo/recovery.ts';
import { SignInLogo } from '../../ui/Logo.tsx';
import { Button, Card, Field, Notice } from '../../ui/primitives.tsx';
import { clockTime } from '../profile/activity.ts';
import { markCodeAccepted } from '../recovery/marks.ts';

function Frame({ title, blurb, children }: { title: string; blurb: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col justify-center gap-4.5 px-[var(--gutter)] py-11">
      <SignInLogo />
      <Card title={title}>
        <div className="flex flex-col gap-3.5">
          <p className="note">{blurb}</p>
          {children}
        </div>
      </Card>
    </main>
  );
}

export function UseRecoveryCode({ onBack, onAccepted }: { onBack: () => void; onAccepted: (left: number) => void }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [pausedUntil, setPausedUntil] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const wrong = codeProblem(code);
    if (wrong !== null) {
      setProblem(wrong);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { left } = await spendRecoveryCode(code);
      markCodeAccepted(left);
      onAccepted(left);
    } catch (error) {
      if (error instanceof RecoveryRefused && error.until !== null) setPausedUntil(error.until);
      else if (error instanceof RecoveryRefused && error.remaining !== null) setProblem(triesLeftText(error.remaining));
      else setProblem(error instanceof Error ? error.message : 'Could not use that code.');
    } finally {
      setBusy(false);
    }
  };

  if (pausedUntil !== null) {
    return (
      <Frame title="Recovery codes are paused" blurb={`For this account, until ${clockTime(pausedUntil)}.`}>
        <div role="status">
          <Notice tone="due">
            Five wrong codes in a quarter of an hour. Codes will work again in an hour. This has been recorded, and the household&rsquo;s owners can
            see it.
          </Notice>
        </div>
        <Button type="button" variant="quiet" onClick={onBack}>
          Back to sign-in
        </Button>
      </Frame>
    );
  }

  return (
    <Frame title="Use a recovery code" blurb="In place of the six-digit code, once.">
      <form className="flex flex-col gap-3.5" onSubmit={(event) => void submit(event)}>
        <Field
          label="Recovery code"
          numeric
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          hint="Ten letters and numbers, from your paper. The dash is optional."
          error={problem}
          value={code}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase());
          }}
        />
        <p className="note">Your password has already been checked: a recovery code replaces the authenticator, never the password.</p>
        <Button type="submit" disabled={busy || code.trim() === ''}>
          {busy ? 'Checking…' : 'Use this code'}
        </Button>
        <button type="button" className="link-strong" onClick={onBack}>
          Back to the six-digit code
        </button>
      </form>
    </Frame>
  );
}

export function CodeAccepted({ left, onContinue }: { left: number; onContinue: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Frame title="Code accepted" blurb="Your old authenticator has been removed.">
      <p className="flex flex-wrap justify-between gap-2 text-caption">
        <span>Recovery codes left</span>
        <strong className="num">
          {left} of {RECOVERY_CODE_COUNT}
        </strong>
      </p>
      <ol className="list-decimal pl-5 text-caption">
        <li>Set up the authenticator on your new phone (next screen).</li>
        <li>If the old phone may be in someone else&rsquo;s hands, then under Profile change your password and sign out of all other devices.</li>
        <li>Make new recovery codes if you used your last few.</li>
      </ol>
      <p className="text-caption">
        <strong>The household&rsquo;s owners will see that a recovery code was used for you today.</strong>
      </p>
      <Button
        type="button"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          void onContinue().finally(() => {
            setBusy(false);
          });
        }}
      >
        Set up my new authenticator
      </Button>
    </Frame>
  );
}

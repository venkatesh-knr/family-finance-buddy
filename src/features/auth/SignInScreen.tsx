/**
 * Sign in — password, then an authenticator code. Always both.
 *
 * There is no link to a sign-up form anywhere on this screen, because there is
 * no sign-up form: accounts exist only by accepting an invite, and the backend
 * has public registration disabled. A stranger who finds the URL sees the home
 * page or this, and can get no further.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  beginTotpEnrolment,
  refreshSignIn,
  signInWithPassword,
  signOut,
  verifyTotpCode,
  type AuthStage,
  type TotpEnrolment,
} from '../../repo/auth.ts';
import { createAccountFromInvite } from '../../repo/invites.ts';
import { SignInLogo } from '../../ui/Logo.tsx';
import { Button, Card, Field, PasswordField, Problem } from '../../ui/primitives.tsx';
import { codeAcceptedLeft, markCodeAccepted, markSecondFactorPassed } from '../recovery/marks.ts';
import { CodeAccepted, UseRecoveryCode } from './RecoverySignIn.tsx';

export function SignInScreen({
  stage,
  email,
  join = false,
  homeLink = false,
}: {
  stage: AuthStage;
  email: string | null;
  /** The invite form, at #/join. */
  join?: boolean;
  /** A way back to the home page: not offered in the installed app, which has none. */
  homeLink?: boolean;
}) {
  // Held here and in the tab, so the screen that says a code was accepted outlasts the session being read again under it.
  const [accepted, setAccepted] = useState<number | null>(codeAcceptedLeft);

  if (stage !== 'signed-out' && accepted !== null) {
    return (
      <CodeAccepted
        left={accepted}
        onContinue={async () => {
          await refreshSignIn();
          markCodeAccepted(null);
          setAccepted(null);
        }}
      />
    );
  }
  if (stage === 'needs-totp-enrolment') return <EnrolTotp email={email} />;
  if (stage === 'needs-totp-code') return <PresentCode email={email} onRecovered={setAccepted} />;
  return <PasswordForm join={join} homeLink={homeLink} />;
}

function Frame({ title, blurb, homeLink, children }: { title: string; blurb: string; homeLink?: boolean; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[420px] flex-col justify-center gap-4.5 px-[var(--gutter)] py-11">
      <div className="flex flex-col gap-1.5">
        <SignInLogo />
        <p className="note">{blurb}</p>
      </div>
      <Card title={title}>{children}</Card>
      {homeLink === true && (
        <a className="note self-center underline" href="#/home">
          Back to the home page
        </a>
      )}
    </main>
  );
}

function PasswordForm({ join, homeLink }: { join: boolean; homeLink: boolean }) {
  if (join) {
    return (
      <RedeemInvite
        homeLink={homeLink}
        onDone={() => {
          window.location.hash = '#/sign-in';
        }}
      />
    );
  }
  return (
    <SignInForm
      homeLink={homeLink}
      onRedeem={() => {
        window.location.hash = '#/join';
      }}
    />
  );
}

function SignInForm({ onRedeem, homeLink }: { onRedeem: () => void; homeLink: boolean }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      setBusy(true);
      setProblem(null);
      try {
        await signInWithPassword(email.trim(), password);
        // The auth subscription in App re-reads the stage from here.
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Sign-in failed.');
      } finally {
        setBusy(false);
      }
    },
    [email, password],
  );

  return (
    <Frame title="Sign in" blurb="Accounts here are created by invitation only." homeLink={homeLink}>
      <form className="flex flex-col gap-3.5" onSubmit={(event) => void submit(event)}>
        <Field
          label="Email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />
        {problem !== null && <Problem>{problem}</Problem>}
        <Button type="submit" disabled={busy}>
          {busy ? 'Checking…' : 'Continue'}
        </Button>
        <p className="note">
          You will be asked for a code from your authenticator app next. Every account on this
          system has one.
        </p>

        <button type="button" className="note self-start underline" onClick={onRedeem}>
          I have an invite code and no account yet
        </button>
      </form>
    </Frame>
  );
}

/**
 * Create an account from an invite code.
 *
 * This has to live on the sign-in screen rather than behind it: someone holding
 * a code has no account, so every other screen is out of reach. It is the one
 * route into this system that does not start with an account already existing.
 */
function RedeemInvite({ onDone, homeLink }: { onDone: () => void; homeLink: boolean }) {
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      setProblem(null);
      setBusy(true);
      try {
        await createAccountFromInvite({ code, email, password });
        setDone(true);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : 'Could not create the account.');
      } finally {
        setBusy(false);
      }
    },
    [code, email, password],
  );

  if (done) {
    return (
      <Frame title="Account created" blurb="One more step.">
        <div className="flex flex-col gap-3.5">
          <p className="text-caption" style={{ color: 'var(--ink-2)' }}>
            You are in the household. Sign in with the address and password you just chose — you
            will then set up an authenticator app, which every account here has.
          </p>
          <Button type="button" onClick={onDone}>
            Sign in
          </Button>
        </div>
      </Frame>
    );
  }

  return (
    <Frame title="Use an invite code" blurb="This is how an account is created here." homeLink={homeLink}>
      <form className="flex flex-col gap-3.5" onSubmit={(event) => void submit(event)}>
        <Field
          label="Invite code"
          numeric
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={10}
          placeholder="XXXXXXXXXX"
          required
          value={code}
          onChange={(event) => {
            setCode(event.target.value.toUpperCase().replace(/[^0-9A-Z]/g, ''));
          }}
        />
        <Field
          label="Your email"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
          }}
        />
        <PasswordField
          label="Choose a password"
          autoComplete="new-password"
          required
          hint="At least 12 characters. A passphrase of a few words is easier to remember and harder to guess."
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
          }}
        />

        {problem !== null && <Problem>{problem}</Problem>}

        <Button type="submit" disabled={busy || code.length !== 10 || password.length < 12}>
          {busy ? 'Creating…' : 'Create my account'}
        </Button>

        <button type="button" className="note self-start underline" onClick={onDone}>
          Back to sign in
        </button>
      </form>
    </Frame>
  );
}

function EnrolTotp({ email }: { email: string | null }) {
  const [enrolment, setEnrolment] = useState<TotpEnrolment | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const started = await beginTotpEnrolment();
        if (!cancelled) setEnrolment(started);
      } catch (error) {
        if (!cancelled) setProblem(error instanceof Error ? error.message : 'Could not start enrolment.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Frame
      title="Set up your authenticator"
      blurb={email === null ? 'One step left.' : `Signed in as ${email}. One step left.`}
    >
      <div className="flex flex-col gap-3.5">
        <p className="text-caption">
          Scan this with an authenticator app — 1Password, Aegis, Google Authenticator, whichever
          you use. A password alone reads nothing here, so this is not optional.
        </p>

        {problem !== null && <Problem>{problem}</Problem>}

        {enrolment === null ? (
          <p className="note">Preparing…</p>
        ) : (
          <>
            {/*
              Setting this up on the phone you are reading it on is the ordinary
              case, and a phone cannot photograph its own screen. So the link
              comes first: it opens the authenticator directly with the secret
              already in it. The QR is for the other case — scanning from a
              second device — and the secret is the fallback for both.
            */}
            <a className="btn btn-primary text-center" href={enrolment.uri}>
              Open my authenticator app
            </a>
            <p className="note">
              That opens the app on this phone with the account already filled in. If nothing
              happens, no authenticator is installed yet — install one, then come back.
            </p>

            <details>
              <summary className="note cursor-pointer">Setting it up on another device?</summary>

              <div className="mt-3 flex flex-col gap-3">
                {enrolment.qrCodeSvg !== null && (
                  <div
                    className="mx-auto rounded bg-white p-3"
                    // Markup, not an image request, so it needs no img-src rule, and checked in
                    // lib/qr.ts before it gets here: anything that is not a plain SVG is null.
                    dangerouslySetInnerHTML={{ __html: enrolment.qrCodeSvg }}
                  />
                )}
                <SecretToType secret={enrolment.secret} />
              </div>
            </details>

            <CodeForm factorId={enrolment.factorId} submitLabel="Confirm and finish" />
          </>
        )}

        <SignOutLink />
      </div>
    </Frame>
  );
}

function PresentCode({ email, onRecovered }: { email: string | null; onRecovered: (left: number) => void }) {
  const [recovering, setRecovering] = useState(false);
  if (recovering) {
    return (
      <UseRecoveryCode
        onBack={() => {
          setRecovering(false);
        }}
        onAccepted={onRecovered}
      />
    );
  }
  return (
    <Frame
      title="Authenticator code"
      blurb={email === null ? 'Second step.' : `Signed in as ${email}. Second step.`}
    >
      <div className="flex flex-col gap-3.5">
        <CodeForm submitLabel="Sign in" />
        <button
          type="button"
          className="link-strong"
          onClick={() => {
            setRecovering(true);
          }}
        >
          Lost your phone? Use a recovery code
        </button>
        <SignOutLink label="Not you? Sign out" />
      </div>
    </Frame>
  );
}

/**
 * The secret, with a copy button.
 *
 * Worth saving somewhere safe as well as scanning: it is the only way to add
 * this account to a new phone later, and there is no recovery path that does
 * not go through the Supabase dashboard.
 */
function SecretToType({ secret }: { secret: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <div className="flex flex-col gap-1.5">
      <span className="label">Or enter this by hand</span>
      <div className="flex flex-wrap items-center gap-2.5">
        <code className="num scroll-x text-cell">{secret}</code>
        <Button
          variant="quiet"
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(secret).then(
              () => {
                setCopied(true);
              },
              () => {
                setCopied(false);
              },
            );
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <span className="note">
        Keep this somewhere safe. It is what lets you add this account to a new phone if you lose
        this one.
      </span>
    </div>
  );
}

function CodeForm({ factorId, submitLabel }: { factorId?: string; submitLabel: string }) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      setBusy(true);
      setProblem(null);
      try {
        // Before the check, not after: the app redraws as soon as the code is accepted.
        markSecondFactorPassed(true);
        await verifyTotpCode(code, factorId);
      } catch (error) {
        markSecondFactorPassed(false);
        setProblem(error instanceof Error ? error.message : 'That code was not accepted.');
      } finally {
        setBusy(false);
      }
    },
    [code, factorId],
  );

  return (
    <form className="flex flex-col gap-3.5" onSubmit={(event) => void submit(event)}>
      <Field
        label="Six-digit code"
        numeric
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        value={code}
        onChange={(event) => {
          setCode(event.target.value.replace(/\D/g, ''));
        }}
      />
      {problem !== null && <Problem>{problem}</Problem>}
      <Button type="submit" disabled={busy || code.length !== 6}>
        {busy ? 'Checking…' : submitLabel}
      </Button>
    </form>
  );
}

function SignOutLink({ label = 'Sign out and start again' }: { label?: string }) {
  return (
    <button
      type="button"
      className="note self-start underline"
      onClick={() => {
        void signOut();
      }}
    >
      {label}
    </button>
  );
}

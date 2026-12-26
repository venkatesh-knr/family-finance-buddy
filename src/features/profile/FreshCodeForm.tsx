/**
 * A fresh six-digit code before something that matters is done: new recovery codes, signing the other devices out, or the holdings file. The code is
 * checked first, and only then is the thing done; a failure of either is said here and the form stays.
 */

import { useState } from 'react';
import { verifyTotpCode } from '../../repo/auth.ts';
import { Button, Field, Problem } from '../../ui/primitives.tsx';

export function FreshCodeForm({
  label = 'Six-digit code',
  hint,
  submitLabel,
  cancelLabel = 'Cancel',
  cancelAsButton = false,
  onConfirmed,
  onCancel,
}: {
  label?: string;
  hint: string;
  submitLabel: string;
  cancelLabel?: string;
  /** Draw Cancel as an outlined button, where a board does. */
  cancelAsButton?: boolean;
  onConfirmed: () => Promise<void>;
  onCancel: () => void;
}) {
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await verifyTotpCode(code);
      await onConfirmed();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That did not work. Try again.');
      setCode('');
      setBusy(false);
    }
  };

  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => void submit(event)}>
      <Field
        // Pressing the button that opened this took its place, so the focus is brought here rather than lost.
        autoFocus
        label={label}
        hint={hint}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        numeric
        value={code}
        onChange={(event) => {
          setCode(event.target.value.replace(/\D/g, ''));
        }}
      />
      {problem !== null && <Problem>{problem}</Problem>}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Checking…' : submitLabel}
        </Button>
        <button type="button" className={cancelAsButton ? 'btn btn-quiet' : 'note underline'} onClick={onCancel}>
          {cancelLabel}
        </button>
      </div>
    </form>
  );
}

/**
 * The day of the month a loan's instalment leaves, under its row on the plan's loans card (docs/design/calendar.md section 9, question 4).
 *
 * It says what the Calendar does with the day, and an owner or a partner can set it, change it or clear it. A card's EMI debt has none: its date is the card statement's due.
 */

import { useState } from 'react';
import { setLiabilityDueDay } from '../../repo/planning.ts';
import type { Liability } from '../../repo/types.ts';
import { Button, Field, Problem } from '../../ui/primitives.tsx';
import { dueDayWords, parseDueDay } from './loanDueDay.ts';

export function LoanDueDay({ liability, editable, onChanged }: { liability: Liability; editable: boolean; onChanged: () => void }) {
  const day = liability.dueDay ?? null;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(day === null ? '' : String(day));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (liability.cardAccountId !== undefined && liability.cardAccountId !== null) return null;
  const words = dueDayWords(day, liability.cadence, liability.isClosed);
  // A day is asked of a monthly loan, as the add form asks it. One that is closed or is not monthly can still have its day cleared or changed where it has one, and is not offered one it would not use.
  const mayHaveDay = !liability.isClosed && liability.cadence === 'monthly';

  const save = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    setProblem(null);
    const read = parseDueDay(text);
    if (!read.ok) {
      setProblem(read.problem);
      return;
    }
    setBusy(true);
    try {
      await setLiabilityDueDay({ id: liability.id, dueDay: read.day });
      setOpen(false);
      onChanged();
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'That could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full" data-testid="loan-due-day">
      {(words !== null || mayHaveDay) && <p className="note">{words ?? 'No day set, so this loan is not on the Calendar.'}</p>}
      {editable && !open && (mayHaveDay || day !== null) && (
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => {
            setText(day === null ? '' : String(day));
            setOpen(true);
          }}
        >
          {day === null ? 'Set the day' : 'Change the day'}
        </button>
      )}
      {editable && open && (
        <form
          className="mt-2 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            void save(event);
          }}
        >
          <div className="w-full sm:w-[160px]">
            <Field
              label="Day of the month"
              numeric
              inputMode="numeric"
              placeholder="5"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
              }}
            />
          </div>
          <Button type="submit" disabled={busy}>
            Save the day
          </Button>
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => {
              setOpen(false);
              setProblem(null);
            }}
          >
            Cancel
          </button>
          {problem !== null && (
            <div className="w-full">
              <Problem>{problem}</Problem>
            </div>
          )}
        </form>
      )}
    </div>
  );
}

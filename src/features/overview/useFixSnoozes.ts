import { useCallback, useEffect, useState } from 'react';
import { putOff } from '../../domain/toFix.ts';
import { listFixSnoozes, saveFixSnoozes } from '../../repo/fixSnoozes.ts';

/**
 * The To fix snoozes of whoever is signed in, and the one thing a person does with them: put an item off for a week.
 *
 * A failed read leaves the list showing everything, which is the safe way to be wrong, and offers no snooze (it could not be added to what is
 * stored); a failed write keeps the item showing and says so. Neither is silent.
 */
export function useFixSnoozes(): {
  readonly snoozes: Readonly<Record<string, string>>;
  /** The read has succeeded. Until then a snooze is not offered: a write built from nothing would replace what is stored. */
  readonly ready: boolean;
  readonly readFailed: boolean;
  readonly saveFailed: boolean;
  readonly snooze: (key: string) => Promise<void>;
} {
  const [snoozes, setSnoozes] = useState<Readonly<Record<string, string>>>({});
  const [ready, setReady] = useState(false);
  const [readFailed, setReadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let live = true;
    listFixSnoozes()
      .then((read) => {
        if (!live) return;
        setSnoozes(read);
        setReady(true);
      })
      .catch(() => {
        if (live) setReadFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const snooze = useCallback(
    async (key: string) => {
      if (!ready) return;
      const next = putOff(snoozes, key, new Date());
      try {
        await saveFixSnoozes(next);
        setSnoozes(next);
        setSaveFailed(false);
      } catch {
        setSaveFailed(true);
      }
    },
    [snoozes, ready],
  );

  return { snoozes, ready, readFailed, saveFailed, snooze };
}

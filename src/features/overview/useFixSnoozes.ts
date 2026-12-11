import { useCallback, useEffect, useState } from 'react';
import { putOff } from '../../domain/toFix.ts';
import { listFixSnoozes, saveFixSnoozes } from '../../repo/fixSnoozes.ts';

/**
 * The To fix snoozes of whoever is signed in, and the one thing a person does with them: put an item off for a week.
 *
 * A failed read leaves the list showing everything, which is the safe way to be wrong, and says so (`failed`); a failed write keeps the item showing
 * and says so. Neither is silent.
 */
export function useFixSnoozes(): {
  readonly snoozes: Readonly<Record<string, string>>;
  readonly failed: boolean;
  readonly snooze: (key: string) => Promise<void>;
} {
  const [snoozes, setSnoozes] = useState<Readonly<Record<string, string>>>({});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    listFixSnoozes()
      .then((read) => {
        if (live) setSnoozes(read);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);

  const snooze = useCallback(
    async (key: string) => {
      const next = putOff(snoozes, key, new Date());
      try {
        await saveFixSnoozes(next);
        setSnoozes(next);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    },
    [snoozes],
  );

  return { snoozes, failed, snooze };
}

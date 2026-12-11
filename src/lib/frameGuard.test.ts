import { describe, expect, it } from 'vitest';
import { breakOutOfFrame, isFramed, type FrameWindow } from './frameGuard.ts';

/** A window to hand the guard. `framed` says whether `top` is something other than itself. */
function fakeWindow(options: { framed: boolean; topThrows?: boolean; navigationThrows?: boolean }) {
  const self = {};
  const calls = { emptied: 0, navigatedTo: null as string | null };
  const top = {
    location: {
      set href(value: string) {
        if (options.navigationThrows === true) throw new Error('Blocked a frame from navigating its parent');
        calls.navigatedTo = value;
      },
      get href() {
        return 'https://parent.example/';
      },
    },
  };
  const win = {
    self,
    get top() {
      if (options.topThrows === true) throw new Error('cross-origin');
      return options.framed ? top : self;
    },
    location: { href: 'https://famfinast.example/app/' },
    document: {
      documentElement: {
        replaceChildren: () => {
          calls.emptied += 1;
        },
      },
    },
  } as unknown as FrameWindow;
  return { win, calls };
}

describe('the frame guard, which stands in for frame-ancestors', () => {
  it('leaves a page that is the top window alone', () => {
    const { win, calls } = fakeWindow({ framed: false });
    expect(isFramed(win)).toBe(false);
    expect(breakOutOfFrame(win)).toBe(false);
    expect(calls).toEqual({ emptied: 0, navigatedTo: null });
  });

  it('puts a framed page at the top, and empties it so nothing is drawn meanwhile', () => {
    const { win, calls } = fakeWindow({ framed: true });
    expect(breakOutOfFrame(win)).toBe(true);
    expect(calls).toEqual({ emptied: 1, navigatedTo: 'https://famfinast.example/app/' });
  });

  it('empties the page even where the frame is not allowed to navigate its parent', () => {
    const { win, calls } = fakeWindow({ framed: true, navigationThrows: true });
    expect(breakOutOfFrame(win)).toBe(true);
    expect(calls).toEqual({ emptied: 1, navigatedTo: null });
  });

  it('takes a browser that will not say what the top window is as framed', () => {
    const { win, calls } = fakeWindow({ framed: false, topThrows: true });
    expect(isFramed(win)).toBe(true);
    expect(breakOutOfFrame(win)).toBe(true);
    expect(calls.emptied).toBe(1);
  });
});

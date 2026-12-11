/**
 * Frame busting, in place of `frame-ancestors`.
 *
 * `frame-ancestors` is the directive that stops another site putting this page in a frame, and it works only as a response header, which GitHub Pages cannot send; in a `<meta>` tag it is
 * ignored. So the page checks for itself: if it is not the top window, it asks the browser to put it there, and failing that (a sandboxed frame may not navigate its parent) it empties
 * itself, so that nothing of the household's is drawn inside somebody else's page. It runs first in `main.tsx`, before anything is rendered.
 *
 * This is a guard, not a boundary: row-level security is the boundary. Behind a host that can send headers, `frame-ancestors 'none'` should replace it (docs/design/trust-and-security.md).
 */

/** The parts of a window the guard touches, so that a test can hand it a fake. */
export interface FrameWindow {
  readonly self: unknown;
  readonly top: { location: { href: string } } | null;
  readonly location: { readonly href: string };
  readonly document: { readonly documentElement: { replaceChildren: () => void } };
}

/** Whether this window is inside a frame. A browser that will not say (a cross-origin top that throws) counts as framed. */
export function isFramed(win: FrameWindow): boolean {
  try {
    return win.top !== win.self;
  } catch {
    return true;
  }
}

/** Leave the frame, or empty the page if it cannot. Returns whether the page was framed. */
export function breakOutOfFrame(win: FrameWindow): boolean {
  if (!isFramed(win)) return false;
  try {
    if (win.top !== null) win.top.location.href = win.location.href;
  } catch {
    // A sandboxed frame is not allowed to navigate its parent.
  }
  win.document.documentElement.replaceChildren();
  return true;
}

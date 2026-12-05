import markColor from './brand/famfinast-mark-color.svg';
import markOnDark from './brand/famfinast-mark-on-dark.svg';
import markOnForest from './brand/famfinast-mark-on-forest.svg';
import wordmarkOnDark from './brand/famfinast-wordmark-on-dark.svg';
import wordmarkOnForest from './brand/famfinast-wordmark-on-forest.svg';
import wordmarkOnLight from './brand/famfinast-wordmark-on-light.svg';

/**
 * The logo (docs/brand/README.md): the leaf F, and the name beside it or below it.
 *
 * The files are the owner's, used as they are: they are not redrawn here and the name is not set in a font. Each is shown as an image, so
 * nothing in the page can reach into it. The images carry no text of their own (`alt=""`); the link or the heading around them is what
 * is named "famfinast".
 *
 * Which pair shows follows the theme in CSS (`.logo-linen`, `.logo-night` in base.css), by the same rule tokens.css uses for the palettes:
 * the system's preference, and an explicit choice over it. Both pairs are in the page; one is `display: none`.
 */

/** The app header's logo: the mark, a thin divider and the wordmark on the bar (the lockup's parts, as separate files; the divider is drawn in CSS and is decorative). It links to the role's first screen (the Overview, for those who have one) and is named for the app. */
export function HeaderLogo({ home, onOpenHome }: { home: string; onOpenHome: () => void }) {
  return (
    <h1 className="app-logo-heading min-w-0">
      <a
        className="app-logo"
        href={`#/${home}`}
        aria-label="famfinast"
        onClick={(event) => {
          // A plain click goes by the app's own routing, which does not stack an entry when the Overview is already showing.
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onOpenHome();
        }}
      >
        <span className="logo-linen app-logo-pair" aria-hidden="true">
          <img className="app-logo-mark" src={markOnForest} alt="" />
          <span className="app-logo-divider" />
          <img className="app-logo-word" src={wordmarkOnForest} alt="" />
        </span>
        <span className="logo-night app-logo-pair" aria-hidden="true">
          <img className="app-logo-mark" src={markOnDark} alt="" />
          <span className="app-logo-divider" />
          <img className="app-logo-word" src={wordmarkOnDark} alt="" />
        </span>
      </a>
    </h1>
  );
}

/** The sign-in screen's logo: the mark large, the wordmark below it, both for the page's own ground (not the bar's). */
export function SignInLogo() {
  return (
    <h1 className="signin-logo" aria-label="famfinast">
      <span className="logo-linen signin-logo-pair" aria-hidden="true">
        <img className="signin-logo-mark" src={markColor} alt="" />
        <img className="signin-logo-word" src={wordmarkOnLight} alt="" />
      </span>
      <span className="logo-night signin-logo-pair" aria-hidden="true">
        <img className="signin-logo-mark" src={markOnDark} alt="" />
        <img className="signin-logo-word" src={wordmarkOnDark} alt="" />
      </span>
    </h1>
  );
}

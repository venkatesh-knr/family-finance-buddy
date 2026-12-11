// The page's own frame check first: if another site has put this page in a frame, it leaves or empties itself before anything is rendered (src/lib/frameGuard.ts).
import { breakOutOfFrame } from './lib/frameGuard.ts';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
// The three typefaces (docs/tokens.md §3), self-hosted, Latin subset only, at the weights the app uses: nothing is fetched from a font host.
import '@fontsource/newsreader/latin-500.css';
import '@fontsource/public-sans/latin-400.css';
import '@fontsource/public-sans/latin-500.css';
import '@fontsource/public-sans/latin-600.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import '@fontsource/ibm-plex-mono/latin-500.css';
import './styles/base.css';

// A framed page is emptied and nothing below runs: no screen is drawn inside another site's page, and no worker is registered for it.
if (!breakOutOfFrame(window)) {
  const container = document.getElementById('root');
  if (container === null) {
    throw new Error('The #root element is missing from index.html.');
  }

  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );

  /*
   * Register the service worker in built output only.
   *
   * Not in dev: a worker sitting in front of Vite's module graph turns every
   * hot reload into a debugging session. BASE_URL rather than a literal path,
   * so the scope follows the deployment rather than assuming a repository name.
   */
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    });
  }
}

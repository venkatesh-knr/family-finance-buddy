import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { contentSecurityPolicy } from './src/lib/csp.ts';

/**
 * Content-security policy, as a `<meta>` tag in the built page (src/lib/csp.ts builds it, from the backend origin, so there is one source of truth). Applied to the built bundle only: the
 * dev server needs the inline scripting that this policy exists to forbid. `frame-ancestors` is not in it: a meta tag cannot carry it, and src/lib/frameGuard.ts stands in.
 */
function cspPlugin(supabaseUrl: string): Plugin {
  const policy = contentSecurityPolicy(supabaseUrl);

  return {
    name: 'finance-buddy-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return {
        html,
        tags: [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}

export default defineConfig(({ mode }) => {
  // The backend's address is a repository variable in CI and a .env value locally, and public by design either way. The process environment comes first (CI), then a local .env,
  // so that a build on this machine carries the same policy as the one that ships.
  const supabaseUrl = process.env['VITE_SUPABASE_URL'] ?? loadEnv(mode, process.cwd(), 'VITE_')['VITE_SUPABASE_URL'] ?? '';

  return {
    // Pages serves the site under /<repo>/. The workflow passes the repository
    // name; a custom domain later means setting VITE_BASE to "/".
    base: process.env['VITE_BASE'] ?? (mode === 'production' ? '/family-finance-buddy/' : '/'),
    plugins: [react(), cspPlugin(supabaseUrl)],
    build: {
      target: 'es2022',
      sourcemap: false,
    },
  };
});

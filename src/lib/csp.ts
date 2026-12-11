/**
 * The Content-Security-Policy the built page carries, in one place (docs/design/trust-and-security.md, "No third-party request on launch").
 *
 * It is a `<meta>` tag, because GitHub Pages cannot send response headers, and it is built from the backend's origin so that the one address the page may talk to is configuration and not
 * a literal. `vite.config.ts` injects it into the built `index.html`; the dev server does not carry it, since Vite's own client needs the inline scripting that this policy forbids.
 *
 * What it allows is what the app does: its own scripts, styles and fonts (the three typefaces are self-hosted, so nothing is fetched from a font host), its own images plus `data:` and
 * `blob:` ones (the QR code of an enrolment, a workbook read on the device), and a connection to itself and to the Supabase project, over https and over its websocket. The statement and
 * eCAS readers run pdf.js's worker from the page's own bundle (`worker-src 'self'`). There is no `unsafe-inline`, no `unsafe-eval` and no `wasm-unsafe-eval`.
 *
 * `frame-ancestors` cannot be set in a meta tag (browsers ignore it there and say so in the console), so it is not here: `frameGuard.ts` does that job in script.
 */

/** The directives, in the order they are written, each with its sources. `connect-src` adds the Supabase origin and its websocket, or nothing when no URL is configured. */
export function policyDirectives(supabaseUrl: string): readonly (readonly [string, readonly string[]])[] {
  let connect: string[] = [];
  try {
    const url = new URL(supabaseUrl);
    connect = [url.origin, `wss://${url.host}`];
  } catch {
    // No URL configured (a bare `vite build` with no env). The policy still applies; the app simply has nothing it is allowed to talk to.
  }
  return [
    ['default-src', ["'self'"]],
    ['script-src', ["'self'"]],
    ['style-src', ["'self'"]],
    ['img-src', ["'self'", 'data:', 'blob:']],
    ['font-src', ["'self'"]],
    ['connect-src', ["'self'", ...connect]],
    ['worker-src', ["'self'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
  ];
}

/** The policy as the meta tag's `content`. */
export function contentSecurityPolicy(supabaseUrl: string): string {
  return policyDirectives(supabaseUrl)
    .map(([name, sources]) => `${name} ${sources.join(' ')}`)
    .join('; ');
}

/** A policy read back into its directives, for a test to compare. */
export function parsePolicy(policy: string): Map<string, string[]> {
  const directives = new Map<string, string[]>();
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (name !== undefined && name !== '') directives.set(name, sources);
  }
  return directives;
}

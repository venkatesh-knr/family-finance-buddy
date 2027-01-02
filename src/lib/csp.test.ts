import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from 'vite';
import { contentSecurityPolicy, parsePolicy } from './csp.ts';

/**
 * The page makes no request to a third party, and says so (docs/design/trust-and-security.md, "No third-party request on launch"; docs/decisions.md, 11 December 2026).
 *
 * The first block holds the policy's builder. The second builds the app as it is shipped, into a scratch folder, and reads the `index.html` that comes out: the policy it carries is the
 * exact one below, no http(s) or websocket origin appears in it but the Supabase project's, and the stylesheet that ships declares the three typefaces from files of its own.
 */

const SUPABASE = 'https://abcdefghijklmnop.supabase.co';

/** The directives, written out in full on purpose: a change to the policy is a change to this list, made knowingly. */
const EXPECTED: Record<string, string[]> = {
  'default-src': ["'self'"],
  'script-src': ["'self'"],
  'style-src': ["'self'"],
  'img-src': ["'self'", 'data:', 'blob:'],
  'font-src': ["'self'"],
  'connect-src': ["'self'", SUPABASE, 'wss://abcdefghijklmnop.supabase.co'],
  'worker-src': ["'self'"],
  'object-src': ["'none'"],
  'base-uri': ["'self'"],
  'form-action': ["'self'"],
};

describe('contentSecurityPolicy', () => {
  it('allows the page itself, and the Supabase project over https and its websocket, and nothing else', () => {
    expect(Object.fromEntries(parsePolicy(contentSecurityPolicy(SUPABASE)))).toEqual(EXPECTED);
  });

  it('allows no inline script or style, no eval, and no WebAssembly compilation', () => {
    const policy = contentSecurityPolicy(SUPABASE);
    for (const word of ["'unsafe-inline'", "'unsafe-eval'", "'wasm-unsafe-eval'", "'unsafe-hashes'", "'strict-dynamic'"]) expect(policy).not.toContain(word);
  });

  it('allows no font host, no wildcard and no scheme that would let a page load from anywhere', () => {
    const policy = contentSecurityPolicy(SUPABASE);
    expect(policy).not.toMatch(/googleapis|gstatic|\*/);
    expect(policy).not.toMatch(/(^|\s)(https?|wss?):(\s|;|$)/);
  });

  it('leaves frame-ancestors out: a meta tag cannot carry it, and the frame guard does that job', () => {
    expect(contentSecurityPolicy(SUPABASE)).not.toContain('frame-ancestors');
  });

  it('with no backend configured, allows only the page itself to be connected to', () => {
    expect(parsePolicy(contentSecurityPolicy('')).get('connect-src')).toEqual(["'self'"]);
    expect(parsePolicy(contentSecurityPolicy('not a url')).get('connect-src')).toEqual(["'self'"]);
  });
});

describe('the built index.html', () => {
  let out = '';
  let html = '';
  let css = '';
  let files: string[] = [];

  beforeAll(async () => {
    out = mkdtempSync(join(tmpdir(), 'famfinast-csp-'));
    // The variables a build reads. The project's own values are public by design, but the test does not need them: a made-up host is enough to show where the policy gets its connect-src.
    process.env['VITE_SUPABASE_URL'] = SUPABASE;
    process.env['VITE_SUPABASE_PUBLISHABLE_KEY'] = 'sb_publishable_test';
    process.env['VITE_BASE'] = '/';
    await build({ logLevel: 'silent', mode: 'production', build: { outDir: out, emptyOutDir: true, write: true } });
    html = readFileSync(join(out, 'index.html'), 'utf8');
    files = readdirSync(join(out, 'assets'));
    css = files
      .filter((name) => name.endsWith('.css'))
      .map((name) => readFileSync(join(out, 'assets', name), 'utf8'))
      .join('\n');
  }, 240_000);

  afterAll(() => {
    if (out !== '') rmSync(out, { recursive: true, force: true });
  });

  it('carries the policy once, as the first thing in the head, with exactly these directives', () => {
    const tags = [...html.matchAll(/<meta\s+http-equiv="Content-Security-Policy"\s+content="([^"]*)"\s*\/?>/g)];
    expect(tags).toHaveLength(1);
    expect(html.indexOf('Content-Security-Policy')).toBeLessThan(html.indexOf('<script'));
    // The attribute is HTML-escaped (the quotes of 'self' are written as &#39;), as a browser reads it back.
    const content = (tags[0]?.[1] ?? '').replaceAll('&#39;', "'").replaceAll('&quot;', '"').replaceAll('&amp;', '&');
    expect(Object.fromEntries(parsePolicy(content))).toEqual(EXPECTED);
  });

  it('names no http(s) or websocket origin but the Supabase project’s', () => {
    // The one other address is the picture a shared link shows: a meta tag that a browser never fetches, whose address has to be absolute.
    // It is the site's own file and is matched whole, so nothing else gets through with it.
    const picture = '<meta property="og:image" content="https://venkatesh-knr.github.io/family-finance-buddy/og-image.png" />';
    expect(html).toContain(picture);
    const origins = new Set([...html.replace(picture, '').matchAll(/\b(?:https?|wss?):\/\/[^\s"'<>;)]+/g)].map((match) => match[0]));
    expect([...origins].sort()).toEqual(['https://abcdefghijklmnop.supabase.co', 'wss://abcdefghijklmnop.supabase.co']);
  });

  it('loads nothing from a font host: no link to one, no preconnect, no stylesheet from elsewhere', () => {
    expect(html).not.toMatch(/googleapis|gstatic|preconnect|rel="stylesheet"[^>]*href="https?:/);
    expect(css).not.toMatch(/googleapis|gstatic|@import\s+url\(https?:/);
  });

  it('declares the three typefaces from files of its own, at the weights the app uses, and inlines none of them', () => {
    const faces = [...css.matchAll(/@font-face\s*\{[^}]*\}/g)].map((match) => match[0]);
    const weights = (family: string) =>
      faces
        .filter((face) => face.includes(`font-family:${family}`) || face.includes(`font-family:"${family}"`) || face.includes(`font-family: ${family}`) || face.includes(`font-family: "${family}"`))
        .map((face) => /font-weight:\s*(\d+)/.exec(face)?.[1])
        .sort();
    expect(weights('Newsreader')).toEqual(['500']);
    expect(weights('Public Sans')).toEqual(['400', '500', '600']);
    expect(weights('IBM Plex Mono')).toEqual(['400', '500']);
    // A face under 4 kB would be inlined as a data: URI, which `font-src 'self'` refuses.
    expect(faces.join('\n')).not.toMatch(/url\(\s*["']?data:/);
    expect(files.filter((name) => /\.woff2$/.test(name)).length).toBeGreaterThanOrEqual(6);
  });

  it('subsets to Latin: no Cyrillic, Greek or Vietnamese face is shipped', () => {
    expect(files.filter((name) => /cyrillic|greek|vietnamese|latin-ext/.test(name))).toEqual([]);
  });
});

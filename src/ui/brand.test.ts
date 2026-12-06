import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * famfinast's name and logo (docs/brand/README.md, docs/decisions.md, 5 December 2026): what the page and the manifest name must exist, be what they
 * say they are, and be the owner's files unchanged.
 */

const read = (path: string): string => readFileSync(path, 'utf8');
const bytes = (path: string): Buffer => readFileSync(path);
/** A PNG's width and height, from its header. */
const pngSize = (path: string): [number, number] => {
  const b = bytes(path);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

const html = read('index.html');
const manifest = JSON.parse(read('public/manifest.webmanifest')) as {
  name: string;
  short_name: string;
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};

describe('the name', () => {
  it('is famfinast, in full and lowercase, in the page and the manifest; the package keeps its technical name', () => {
    expect(html).toMatch(/<title>famfinast<\/title>/);
    expect(html).toMatch(/apple-mobile-web-app-title" content="famfinast"/);
    expect(manifest.name).toBe('famfinast');
    expect(manifest.short_name).toBe('famfinast');
    // The package, the repository and the code keep the technical name and its slug (the maintainer, 6 December 2026).
    expect((JSON.parse(read('package.json')) as { name: string }).name).toBe('family-finance-buddy');
    expect(html).not.toMatch(/Family Finance Buddy/);
  });
});

describe('the icons', () => {
  const linked = [...html.matchAll(/<link\s+[^>]*rel="(?:icon|apple-touch-icon|manifest)"[^>]*>/g)].map((m) => /href="([^"]+)"/.exec(m[0])?.[1] ?? '');

  it('are every one a file that exists, as index.html links them', () => {
    expect(linked).toEqual(expect.arrayContaining(['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'manifest.webmanifest']));
    for (const href of linked) expect(existsSync(`public/${href}`), href).toBe(true);
  });

  it('are in the manifest at the size they say, the maskable one marked', () => {
    for (const icon of manifest.icons) {
      expect(existsSync(`public/${icon.src}`), icon.src).toBe(true);
      const [w, h] = icon.sizes.split('x').map(Number);
      expect(pngSize(`public/${icon.src}`)).toEqual([w, h]);
    }
    expect(manifest.icons.filter((icon) => icon.purpose === 'maskable').map((icon) => icon.src)).toEqual(['icon-maskable-512.png']);
    expect(manifest.icons.some((icon) => icon.purpose === 'any' && icon.sizes === '192x192')).toBe(true);
    expect(pngSize('public/favicon-32.png')).toEqual([32, 32]);
    expect(pngSize('public/apple-touch-icon.png')).toEqual([180, 180]);
  });

  it('are the owner’s files as drawn, copied and not redrawn', () => {
    for (const file of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon.svg', 'favicon-32.png']) {
      expect(bytes(`public/${file}`).equals(bytes(`docs/brand/${file}`)), file).toBe(true);
    }
  });
});

describe('the logo in the app', () => {
  it('is the owner’s SVGs as drawn: every one in src/ui/brand is the file in docs/brand', () => {
    const files = readdirSync('src/ui/brand').filter((file) => file.endsWith('.svg'));
    expect(files.length).toBeGreaterThanOrEqual(6);
    for (const file of files) expect(bytes(`src/ui/brand/${file}`).equals(bytes(`docs/brand/${file}`)), file).toBe(true);
  });
});

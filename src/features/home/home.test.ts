import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** What can be checked of the home page by reading its own files (docs/design/home-page.md section 8). */
const here = new URL('./', import.meta.url);
const sources = readdirSync(here).filter((name) => /\.tsx?$/.test(name) && !name.endsWith('.test.ts'));
const read = (path: string) => readFileSync(new URL(path, here), 'utf8');
const all = sources.map(read).join('\n');

describe('the home page’s files', () => {
  it('HP-I8: have no inline style and no outside address', () => {
    expect(all).not.toMatch(/style=/);
    expect(`${all}\n${read('home.css')}`).not.toMatch(/https?:\/\//);
  });

  it('HP-I11: say nothing of reviews, user counts, badges or backups', () => {
    expect(all).not.toMatch(/testimonial|trusted by|\bbackups?\b|certified|github/i);
  });

  it('has a title, a text and an image for a shared link, the image being a file of the site', () => {
    const html = read('../../../index.html');
    for (const property of ['og:title', 'og:description', 'og:image']) expect(html).toContain(`property="${property}"`);
    expect(html).toContain('/family-finance-buddy/og-image.png');
    // A PNG's width and height are the two numbers after its first sixteen bytes.
    const png = readFileSync(new URL('../../../public/og-image.png', here));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });

  it('HP-I14: stop every animation and transition for a reader who asks for less motion', () => {
    expect(read('home.css')).toMatch(/prefers-reduced-motion: reduce\)[\s\S]*animation: none !important;[\s\S]*transition: none !important;/);
  });

  it('HP-I15: are reached only through a lazy import, so a signed-in person does not download them', () => {
    const app = read('../../app/App.tsx');
    expect(app).toMatch(/lazy\(\(\) => import\('\.\.\/features\/home\/HomePage\.tsx'\)/);
    expect(app).not.toMatch(/^import .*features\/home\//m);
  });
});

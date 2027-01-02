import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PAGES, livePageIds } from './pageList.ts';
import { LIVE_PAGES } from './pages.tsx';

const draft = (id: string) => new URL(`../../../docs/drafts/site/${id}.md`, import.meta.url);

describe('HP-I16: one list says which pages are live, and a live page is finished', () => {
  it('has a page for each live name and none for any other', () => {
    expect(Object.keys(LIVE_PAGES).sort()).toEqual([...livePageIds].sort());
  });

  it('has no blank and does not say Draft on a live page', () => {
    for (const [id, Page] of Object.entries(LIVE_PAGES)) {
      const text = renderToStaticMarkup(createElement(Page));
      expect(text, id).not.toMatch(/\[blank|\bdraft\b|to be decided|to be announced/i);
    }
  });

  it('keeps each page that is not live as a draft in the repository, outside the build', () => {
    for (const page of PAGES.filter((p) => !p.live)) {
      expect(existsSync(draft(page.id)), page.id).toBe(true);
      expect(readFileSync(draft(page.id), 'utf8')).toContain('Draft, not on the site');
    }
  });

  it('HP-I11: leaves out what waits on the incident guide, and any link to a page that is not live', () => {
    const security = renderToStaticMarkup(createElement(LIVE_PAGES.security));
    expect(security).not.toMatch(/we would tell you|href=/i);
  });
});

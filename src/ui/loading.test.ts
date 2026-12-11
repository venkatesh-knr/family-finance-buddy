import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Loading } from './primitives.tsx';

/** The loading note is a status (docs/design/states-checklist.md, L1), says the same words everywhere, and keeps its spacing. */
describe('Loading', () => {
  it('is a status carrying the word, so a screen reader is told the page is waiting', () => {
    expect(renderToStaticMarkup(createElement(Loading))).toBe('<p role="status" class="note">Loading…</p>');
  });

  it('keeps the spacing a screen gave it', () => {
    expect(renderToStaticMarkup(createElement(Loading, { className: 'px-4.5 py-4.5' }))).toBe(
      '<p role="status" class="note px-4.5 py-4.5">Loading…</p>',
    );
  });
});

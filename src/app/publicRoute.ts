/**
 * The addresses a signed-out visitor has (docs/design/home-page.md section 2): the home page, Sign in and the invite form.
 * Pure: the hash and whether this is the installed app are passed in. The app's own screens stay with route.ts.
 */

import { livePageIds, type LivePageId } from '../features/home/pageList.ts';

export type PublicPage = 'home' | 'sign-in' | 'join' | LivePageId;

const parts = (hash: string): { readonly name: string; readonly query: URLSearchParams } => {
  const [name = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  return { name, query: new URLSearchParams(query) };
};

/** An app address shows Sign in and is left alone, so the screen asked for opens once the person is in. */
export function publicPage(hash: string, { standalone }: { readonly standalone: boolean }): PublicPage {
  const { name } = parts(hash);
  if (name === 'join') return 'join';
  // A live page opens in the installed app too: it was asked for by name.
  if (livePageIds.includes(name)) return name as LivePageId;
  if (name === '' || name === 'home') return standalone ? 'sign-in' : 'home';
  return 'sign-in';
}

export function homeSection(hash: string): string | null {
  const { name, query } = parts(hash);
  return name === 'home' || name === '' ? query.get('section') : null;
}

export function isPublicAddress(hash: string): boolean {
  return ['home', 'sign-in', 'join', ...livePageIds].includes(parts(hash).name);
}

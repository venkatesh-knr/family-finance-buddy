/**
 * The addresses a signed-out visitor has (docs/design/home-page.md section 2): the home page, Sign in and the invite form.
 * Pure: the hash and whether this is the installed app are passed in. The app's own screens stay with route.ts.
 */

export type PublicPage = 'home' | 'sign-in' | 'join';

const parts = (hash: string): { readonly name: string; readonly query: URLSearchParams } => {
  const [name = '', query = ''] = hash.replace(/^#\/?/, '').split('?');
  return { name, query: new URLSearchParams(query) };
};

/** An app address shows Sign in and is left alone, so the screen asked for opens once the person is in. */
export function publicPage(hash: string, { standalone }: { readonly standalone: boolean }): PublicPage {
  const { name } = parts(hash);
  if (name === 'join') return 'join';
  if (name === '' || name === 'home') return standalone ? 'sign-in' : 'home';
  return 'sign-in';
}

export function homeSection(hash: string): string | null {
  const { name, query } = parts(hash);
  return name === 'home' || name === '' ? query.get('section') : null;
}

export function isPublicAddress(hash: string): boolean {
  return ['home', 'sign-in', 'join'].includes(parts(hash).name);
}

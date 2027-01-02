/**
 * Which public pages are live (home-page.md section 3, HP-I16). A page that is not live has no route, no link and no
 * code in the build: its draft waits in docs/drafts/site, with blanks the owner has to decide and a lawyer has to read.
 */

export const PAGES = [
  { id: 'security', title: 'Security', live: true },
  { id: 'about', title: 'About famfinast', live: true },
  { id: 'terms', title: 'Terms of use', live: false },
  { id: 'privacy', title: 'Privacy notice', live: false },
  { id: 'refunds', title: 'Cancellation and refunds', live: false },
  { id: 'contact', title: 'Contact and grievance', live: false },
  { id: 'report', title: 'Report a security problem', live: false },
] as const;

export type LivePageId = Extract<(typeof PAGES)[number], { live: true }>['id'];

export const livePageIds: readonly string[] = PAGES.filter((p) => p.live).map((p) => p.id);

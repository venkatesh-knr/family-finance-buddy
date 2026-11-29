/**
 * Which screens a role is given.
 *
 * The database decides what a role may read (`20260925120000_narrow_reads.sql`);
 * this decides which screens are worth showing for what is left. They answer
 * different questions and neither replaces the other: hiding a tab is not
 * security, and a policy that returns fewer rows does not make Overview true.
 *
 * Overview's net worth and FIRE's plan are household-wide figures. A contributor
 * can read only their own rows, so those screens would add up what they can see
 * and present it as the household's, a partial figure that looks complete,
 * which is the failure this app is built against. So they are not offered.
 * A contributor gets the summary (sums, from the definer functions) in their
 * place, plus the screens that are about their own records.
 *
 * Deny by default: a role that is missing or unrecognised gets the summary, the
 * one screen that is the same for everybody who can see a household at all.
 */

import type { HouseholdRole } from '../repo/types.ts';

export type AppScreen =
  | 'overview'
  | 'summary'
  | 'money'
  | 'accounts'
  | 'holdings'
  | 'tax'
  | 'fire'
  | 'insurance'
  | 'property'
  | 'reports'
  | 'calendar'
  | 'more'
  | 'holding'
  | 'profile'
  | 'settings';

/** The screens in the navigation, in order, for a role. */
export function screensFor(role: HouseholdRole | null): readonly AppScreen[] {
  switch (role) {
    case 'owner':
    case 'partner':
      return ['overview', 'money', 'holdings', 'fire', 'more'];
    case 'contributor':
      // Their own accounts are in the bar: a contributor has no More to keep them behind.
      return ['summary', 'money', 'accounts', 'holdings', 'tax'];
    case 'viewer':
    case null:
      return ['summary'];
  }
}

/**
 * The screens behind More, for the roles that have one. The bar has five slots and they are full, so what
 * is opened less than daily goes behind the fifth: Tax is a quarterly screen holding a daily slot, and
 * Insurance is one nobody opens twice a week. A contributor's bar has room for Tax and no More, and a
 * viewer has the summary alone.
 */
export function moreFor(role: HouseholdRole | null): readonly AppScreen[] {
  switch (role) {
    case 'owner':
    case 'partner':
      return ['accounts', 'tax', 'reports', 'insurance', 'calendar', 'property'];
    case 'contributor':
    case 'viewer':
    case null:
      return [];
  }
}

/**
 * What a role can do, in a sentence, so nobody has to guess (blueprint, Profile). It says what the database lets
 * the role do, which is narrower than what every screen offers.
 */
export function roleSummary(role: HouseholdRole | null): string {
  switch (role) {
    case 'owner':
      return 'Can see and change everything in this household, invite people, change roles and reset a demo household.';
    case 'partner':
      return 'Can see and change everything in this household, apart from inviting people and changing roles.';
    case 'contributor':
      return 'Can add expenses and holdings under their own name and read their own entries. The household’s totals are on the Summary.';
    case 'viewer':
      return 'Can read the household’s Summary and nothing else.';
    case null:
      return 'Has no role in this household yet.';
  }
}

/** Profile and Settings are reached from the account menu, by everybody. */
const FOR_EVERYONE: readonly AppScreen[] = ['profile', 'settings'];

/**
 * The screen to actually show: the one asked for if the role may have it, and
 * otherwise the first the role has. A hash somebody typed or a link somebody
 * followed is a request, not a grant.
 */
export function allowedScreen(role: HouseholdRole | null, wanted: AppScreen): AppScreen {
  if (FOR_EVERYONE.includes(wanted)) return wanted;
  const own = screensFor(role);
  // A holding's own screen is Holdings, one level down: whoever has the list has the holding.
  if (wanted === 'holding') return own.includes('holdings') ? 'holding' : (own[0] ?? 'summary');
  if (own.includes(wanted) || moreFor(role).includes(wanted)) return wanted;
  return own[0] ?? 'summary';
}

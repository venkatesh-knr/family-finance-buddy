/**
 * The shell.
 *
 * No router: the skeleton has one screen and a sign-in gate, and a router for
 * that is a dependency plus a Pages base-path plus a 404 fallback bought with
 * nothing. It arrives with the second screen.
 *
 * Note what the gate is not doing. It decides what to *render*; it is not what
 * keeps household A's data away from household B, nor what makes the second
 * factor mandatory. Both of those are policies in the database, tested in
 * supabase/tests, and they hold whether or not this file is running.
 */

import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccountsTab } from '../features/money/AccountsTab.tsx';
import { MoneyScreen } from '../features/money/MoneyScreen.tsx';
import { usePostRecurring } from './usePostRecurring.ts';
import { OverviewScreen } from '../features/overview/OverviewScreen.tsx';
import { ToFixScreen } from '../features/overview/ToFixScreen.tsx';
import { HoldingsScreen } from '../features/holdings/HoldingsScreen.tsx';
import { FireScreen } from '../features/plan/PlanScreen.tsx';
import { TaxScreen } from '../features/tax/TaxScreen.tsx';
import { InsuranceScreen } from '../features/insurance/InsuranceScreen.tsx';
import { PropertyScreen } from '../features/property/PropertyScreen.tsx';
import { CalendarScreen } from '../features/calendar/CalendarScreen.tsx';
import { ReportsScreen } from '../features/reports/ReportsScreen.tsx';
import { MoreScreen } from './MoreScreen.tsx';
import { ProfileScreen } from '../features/profile/ProfileScreen.tsx';
import { SettingsScreen } from '../features/settings/SettingsScreen.tsx';
import { SignInScreen } from '../features/auth/SignInScreen.tsx';
import { RecoveryGate } from '../features/recovery/RecoveryGate.tsx';
import { currentAuthState, signOut, subscribeToAuth, type AuthState } from '../repo/auth.ts';
import { isConfigured } from '../repo/client.ts';
import { Card, EyeIcon, Problem } from '../ui/primitives.tsx';
import { NavGlyph } from './NavGlyph.tsx';
import { NAV_GLYPHS } from './navGlyphs.ts';
import { useScreen, type Screen } from './useScreen.ts';
import { HeaderLogo } from '../ui/Logo.tsx';
import { allowedScreen, moreFor, screensFor } from '../domain/access.ts';
import { SummaryScreen } from '../features/summary/SummaryScreen.tsx';
import { HouseholdProvider, HouseholdSwitcher, useHouseholdChoice } from './household.tsx';
import { ScopeProvider } from './scope.tsx';
import { useTheme, type ThemeChoice } from './theme.tsx';
import {
  DISPLAY_CURRENCY,
  HIDE_AMOUNTS_BY_DEFAULT,
  useDeviceChoice,
  useDevicePreference,
} from './preferences.ts';
import { AccountMenu } from './AccountMenu.tsx';
import { ScreenBar } from './ScreenBar.tsx';
import { isPublicAddress, publicPage } from './publicRoute.ts';

// The public home page is its own chunk, with its stylesheet and font: somebody signed in never downloads it (HP-I15).
const HomePage = lazy(() => import('../features/home/HomePage.tsx').then((m) => ({ default: m.HomePage })));

/** Opened from the home screen, as an installed app, and not in a browser tab. */
const isInstalled = (): boolean => window.matchMedia('(display-mode: standalone)').matches;

/** What a signed-out visitor sees at the address showing (publicRoute.ts): the home page or one of its pages, Sign in or the invite form. */
function SignedOut({ email }: { email: string | null }) {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
    };
  }, []);

  const standalone = isInstalled();
  const page = publicPage(hash, { standalone });
  if (page !== 'sign-in' && page !== 'join') {
    return (
      <Suspense fallback={<p className="note px-[var(--gutter)] py-11">Starting…</p>}>
        <HomePage page={page === 'home' ? null : page} />
      </Suspense>
    );
  }
  return <SignInScreen stage="signed-out" email={email} join={page === 'join'} homeLink={!standalone} />;
}

/**
 * Household is gone as a destination of its own; administering who belongs to
 * one is a household setting, and having it beside Expenses implied it was
 * somewhere you go often. It is somewhere you go twice a year.
 *
 * Profile and Settings are reachable from the account menu rather than the
 * tabs, because neither is a place you are working — they are places you go
 * to change how the working places behave, and a tab for each would give them
 * the same weight as the ledger.
 */

/**
 * Still no router — but the screen is in the URL now, and Back works.
 *
 * It was React state, which meant no history entries at all: pressing Back
 * from any screen left the app. On Android, where Back is the primary
 * navigation gesture, that is not a rough edge. See `useScreen.ts` for why a
 * hash rather than a path, and why sixty lines there is still not a router.
 */
/**
 * The glyph in the bottom bar is `NavGlyph`, keyed by the screen. It is for a phone, where a label
 * alone is too small to aim at, and never appears without its word: an icon on its own is a guess, and
 * this app is used by people who did not choose it.
 */
const ALL_SCREENS: readonly (readonly [Screen, string])[] = [
  ['overview', 'Overview'],
  ['summary', 'Summary'],
  ['money', 'Money'],
  ['accounts', 'Accounts'],
  ['holdings', 'Holdings'],
  ['tax', 'Tax'],
  ['fire', 'FIRE'],
  ['insurance', 'Insurance'],
  ['property', 'Property'],
  ['more', 'More'],
];

export function App() {
  const { choice, setChoice } = useTheme();
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [hideByDefault, setHideByDefault] = useDevicePreference(HIDE_AMOUNTS_BY_DEFAULT, false);
  // Seeded from the preference, then owned by the session: turning amounts on
  // to read something should not quietly rewrite what the device does next
  // time it opens.
  const [privacy, setPrivacy] = useState(hideByDefault);
  // Empty until somebody chooses: the household's base currency is the answer
  // for a device that has never been asked.
  const [displayCurrency, setDisplayCurrency] = useDeviceChoice(DISPLAY_CURRENCY, '');
  const { screen, params, setScreen } = useScreen();

  const wasSignedIn = useRef(false);
  const refreshAuth = useCallback(async () => {
    try {
      const next = await currentAuthState();
      // Signing out returns to Sign in, not to the home page (HP-I4), whichever way the session ended.
      if (next.stage === 'signed-out' && wasSignedIn.current) {
        window.history.replaceState(window.history.state, '', '#/sign-in');
      }
      wasSignedIn.current = next.stage !== 'signed-out';
      setAuth(next);
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Could not read the session.');
    }
  }, []);

  useEffect(() => {
    if (!isConfigured()) {
      setProblem(
        'VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are not set. Copy .env.example to .env and fill both in.',
      );
      return;
    }
    void refreshAuth();
    return subscribeToAuth(() => {
      void refreshAuth();
    });
  }, [refreshAuth]);

  if (problem !== null && auth === null) {
    return (
      <main className="mx-auto max-w-app px-[var(--gutter)] py-11">
        <Card title="Not configured">
          <Problem>{problem}</Problem>
        </Card>
      </main>
    );
  }

  if (auth === null) {
    return <p className="note px-[var(--gutter)] py-11">Starting…</p>;
  }

  if (auth.stage === 'signed-out') {
    return <SignedOut email={auth.email} />;
  }

  // A half-finished sign-in shows its step whatever the address (HP-I5).
  if (auth.stage !== 'signed-in') {
    return <SignInScreen stage={auth.stage} email={auth.email} />;
  }

  return (
    <RecoveryGate email={auth.email}>
    <HouseholdProvider>
      <ScopeProvider>
      <SignedIn
        privacy={privacy}
        setPrivacy={setPrivacy}
        hideAmountsByDefault={hideByDefault}
        onHideAmountsByDefault={setHideByDefault}
        choice={choice}
        setChoice={setChoice}
        email={auth.email}
        screen={screen}
        params={params}
        setScreen={setScreen}
        displayCurrency={displayCurrency}
        onDisplayCurrency={setDisplayCurrency}
      />
      </ScopeProvider>
    </HouseholdProvider>
    </RecoveryGate>
  );
}

/**
 * The signed-in shell.
 *
 * Separate from App because it reads the chosen household, and a component
 * cannot consume a provider it is itself rendering.
 */
function SignedIn({
  privacy,
  setPrivacy,
  choice,
  setChoice,
  email,
  screen: requestedScreen,
  params,
  setScreen,
  hideAmountsByDefault,
  onHideAmountsByDefault,
  displayCurrency,
  onDisplayCurrency,
}: {
  privacy: boolean;
  setPrivacy: (update: (on: boolean) => boolean) => void;
  choice: ThemeChoice;
  setChoice: (next: ThemeChoice) => void;
  email: string | null;
  screen: Screen;
  /** The filters in the URL, which on Holdings are the class being looked at. */
  params: URLSearchParams;
  setScreen: (next: Screen, filters?: Readonly<Record<string, string | undefined>>) => void;
  hideAmountsByDefault: boolean;
  onHideAmountsByDefault: (next: boolean) => void;
  /** Empty means the household's base currency. */
  displayCurrency: string;
  onDisplayCurrency: (next: string) => void;
}) {
  const { current } = useHouseholdChoice();
  const householdId = current?.household.id ?? null;
  const role = current?.role ?? null;
  // The recurring entries that have come due are made when an owner or a partner opens the app; the Expenses screen reads again when some were.
  const recurringMade = usePostRecurring(householdId, role);

  // What was asked for (a hash somebody typed, a link followed) is a request and
  // not a grant: the role decides which screen is actually shown, and which
  // appear in the navigation. The database enforces what each may read; this is
  // what is worth showing for what is left.
  const screen = allowedScreen(role, requestedScreen);
  const homeScreen = screensFor(role)[0] ?? 'summary';
  // A public address is nobody's screen once signed in: it becomes the role's first one (HP-I3). Waits for the role.
  useEffect(() => {
    if (role === null || !isPublicAddress(window.location.hash)) return;
    window.history.replaceState(window.history.state, '', `#/${homeScreen}`);
    setScreen(homeScreen);
  }, [role, homeScreen, params, setScreen]);
  const SCREENS = useMemo(
    () => screensFor(role).flatMap((id) => ALL_SCREENS.filter(([screenId]) => screenId === id)),
    [role],
  );
  // The screens behind More, and More itself lit while one of them (or Profile or Settings) is showing,
  // so the bar still says where you are.
  const behindMore = useMemo(() => [...moreFor(role), 'profile' as const, 'settings' as const], [role]);
  const isPressed = (id: Screen): boolean =>
    screen === id ||
    (id === 'more' && behindMore.includes(screen)) ||
    // A holding's own screen is Holdings, one level down.
    (id === 'holdings' && screen === 'holding');

  // The screens one level below More. On a phone each opens with a bar of its own, "‹ More", its name and the
  // privacy switch, in place of the app's header and the household strip; a wide screen keeps both. A contributor
  // reaches Tax from the bar itself and has no More to go back to, so keeps the ordinary header.
  // The page that imports a broker's file is one level below Holdings, and has the same bar on a phone.
  const brokerImport = screen === 'holdings' && params.get('import') === 'broker';
  // So is the holdings export.
  const holdingsExport = screen === 'holdings' && params.get('export') === 'holdings';
  const subTitle = brokerImport
    ? "Import a broker's file"
    : holdingsExport
    ? 'Export my investments'
    : SCREENS.some(([id]) => id === 'more')
      ? ({ accounts: 'Accounts', tax: 'Tax', insurance: 'Insurance', calendar: 'Calendar', property: 'Property', reports: 'Reports', profile: 'Profile', settings: 'Settings' } as Partial<
          Record<Screen, string>
        >)[screen] ?? null
      : null;

  /**
   * The class Holdings is filtered to, read from the URL (`#/holdings?kind=deposit`, HD-I4).
   *
   * It lived in this component's state, set by a click on Overview and cleared by the tabs. In the URL it
   * is a link: an Overview allocation row points straight at it, the back button undoes it, and arriving
   * at Holdings by asking for Holdings (the bare `#/holdings`) means all of them, so a filter cannot
   * outlive the click that set it and leave a list quietly missing rows.
   */
  const holdingsFilter = {
    ...(params.get('kind') ? { kind: params.get('kind') as string } : {}),
    ...(params.get('earmark') ? { earmark: params.get('earmark') as string } : {}),
    ...(params.get('currency') ? { currency: params.get('currency') as string } : {}),
  };

  return (
    <div className="min-h-screen">
      {subTitle !== null && (
        <ScreenBar
          title={subTitle}
          backLabel={brokerImport || holdingsExport ? 'Holdings' : 'More'}
          onBack={() => {
            setScreen(brokerImport || holdingsExport ? 'holdings' : 'more');
            window.scrollTo({ top: 0 });
          }}
          privacy={privacy}
          onTogglePrivacy={() => {
            setPrivacy((on) => !on);
          }}
          showPrivacy={screen === 'accounts' || screen === 'tax' || screen === 'insurance' || screen === 'calendar' || screen === 'property' || screen === 'profile' || screen === 'reports'}
          subtitle={screen === 'calendar' ? 'What falls due, soonest first' : undefined}
          householdKind={current?.household.kind ?? null}
        />
      )}
      <header
        className={`app-bar inset-safe-top inset-safe-x mb-4.5 ${subTitle === null && screen !== 'holding' ? 'flex' : 'hide-narrow-flex'} flex-wrap items-center justify-between gap-x-3 gap-y-2.5 pb-3.5`}
      >
        {/*
          The logo: the mark and the name as the owner drew them (docs/brand/README.md), named "famfinast" and linking to the role's first screen (the Overview, or Summary for a contributor or a viewer). It is
          the page's h1, and it shrinks before it wraps; at large text the wordmark gives way to the mark alone (.app-logo-word in base.css).
        */}
        <HeaderLogo
          home={homeScreen}
          onOpenHome={() => {
            setScreen(homeScreen);
            window.scrollTo({ top: 0 });
          }}
        />

        <div className="flex flex-wrap items-center gap-3">
          {/*
            A switch, not a choice among options — so a button that is pressed
            or not, rather than a segmented control containing one item, which
            is a control shape that means "pick one of these".
          */}
          <button
            type="button"
            className="iconbtn"
            aria-pressed={privacy}
            aria-label={privacy ? 'Amounts hidden. Show them.' : 'Amounts shown. Hide them.'}
            onClick={() => {
              setPrivacy((on) => !on);
            }}
          >
            {/*
              A struck eye for hidden, an open one for shown — the same
              reading as the password field, and a picture of the thing the
              switch does. The rupee sign that was here said "money", not
              "hidden", and it sat wrong beside a Latin word at any size.
            */}
            <EyeIcon crossed={privacy} />
            {/*
              The words go on a narrow screen and the icon carries it, with the
              button's own label doing the work a sighted user gets from
              context. Two words here were the difference between one header
              row and two.
            */}
            <span className="hide-narrow">{privacy ? 'Amounts hidden' : 'Amounts shown'}</span>
          </button>

          {/*
            Theme has moved to Settings. It is a preference set once, and the
            top bar is for what you reach for while working — which privacy
            mode genuinely is, on a device somebody else might glance at.
          */}
          <AccountMenu
            email={email}
            role={current?.role ?? null}
            householdName={current?.household.name ?? null}
            onProfile={() => {
              setScreen('profile');
            }}
            onSettings={() => {
              setScreen('settings');
            }}
            onSignOut={() => {
              void signOut();
            }}
          />
        </div>
      </header>

      {/*
        Scrolls sideways rather than wrapping. Five tabs plus a household
        switcher took two rows on a phone, and a second row of chrome costs
        more than a scroll that most people never need — the first tabs are
        the ones they want.
      */}
      <nav
        className={`inset-safe-x mx-auto mb-4.5 ${subTitle === null && screen !== 'holding' ? 'flex' : 'hide-narrow-flex'} max-w-app items-center justify-between gap-3 scroll-x`}
      >
        {/*
          Hidden on a phone, where the bar at the bottom does this job under
          somebody's thumb. Kept above the breakpoint because a bottom bar on a
          wide screen is a long way from where the eye already is.
        */}
        <div className="segmented segmented-primary shrink-0 hide-narrow-flex" role="group" aria-label="Screen">
          {SCREENS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={isPressed(id)}
              onClick={() => {
                setScreen(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {/*
          Beside the screen tabs, because switching changes what every one of
          them is about (§783). It shows the household name when there is only
          one, so the demo badge has somewhere to live either way.
        */}
        <HouseholdSwitcher />
      </nav>

      {/* One width for every screen, Overview included, so the tabs stay put from one to the next. */}
      <main
        className={`inset-safe-x inset-safe-bottom mx-auto max-w-app pb-nav`}
      >
        {screen === 'fire' && (
          <FireScreen
            privacy={privacy}
            householdId={householdId}
            displayCurrency={displayCurrency}
          />
        )}
        {screen === 'profile' && <ProfileScreen email={email} householdId={householdId} privacy={privacy} />}
        {screen === 'settings' && (
          <SettingsScreen
            householdId={householdId}
            privacy={privacy}
            recurringMade={recurringMade}
            theme={choice}
            onTheme={setChoice}
            hideAmountsByDefault={hideAmountsByDefault}
            onHideAmountsByDefault={onHideAmountsByDefault}
            displayCurrency={displayCurrency}
            onDisplayCurrency={onDisplayCurrency}
          />
        )}
        {screen === 'overview' && params.get('view') === 'to-fix' && (
          <ToFixScreen householdId={householdId} displayCurrency={displayCurrency} />
        )}
        {screen === 'overview' && params.get('view') !== 'to-fix' && (
          <OverviewScreen
            privacy={privacy}
            householdId={householdId}
            displayCurrency={displayCurrency}
            onOpenInsurance={() => {
              setScreen('insurance');
            }}
          />
        )}
        {screen === 'money' && (
          <MoneyScreen
            privacy={privacy}
            householdId={householdId}
            recurringMade={recurringMade}
            displayCurrency={displayCurrency}
          />
        )}
        {screen === 'accounts' && <AccountsTab householdId={householdId} privacy={privacy} />}
        {(screen === 'holdings' || screen === 'holding') && (
          <HoldingsScreen
            privacy={privacy}
            onTogglePrivacy={() => {
              setPrivacy((on) => !on);
            }}
            householdId={householdId}
            filter={holdingsFilter}
            holdingId={screen === 'holding' ? (params.get('id') ?? '') : null}
            holdingsExport={holdingsExport}
            onHoldingsExport={(open) => {
              setScreen('holdings', open ? { export: 'holdings' } : {});
              window.scrollTo({ top: 0 });
            }}
            brokerImport={brokerImport}
            onBrokerImport={(open) => {
              setScreen('holdings', open ? { import: 'broker' } : {});
              window.scrollTo({ top: 0 });
            }}
          />
        )}
        {screen === 'tax' && <TaxScreen privacy={privacy} householdId={householdId} />}
        {screen === 'insurance' && <InsuranceScreen privacy={privacy} householdId={householdId} />}
        {screen === 'calendar' && <CalendarScreen privacy={privacy} householdId={householdId} />}
        {screen === 'property' && <PropertyScreen privacy={privacy} householdId={householdId} />}
        {screen === 'reports' && <ReportsScreen key={householdId ?? 'none'} householdId={householdId} isDemo={current?.household.kind === 'demo'} privacy={privacy} role={role} />}
        {screen === 'more' && (
          <MoreScreen
            screens={behindMore}
            role={role}
            householdId={householdId}
            privacy={privacy}
            onOpen={(next) => {
              setScreen(next);
              window.scrollTo({ top: 0 });
            }}
          />
        )}
        {screen === 'summary' && <SummaryScreen privacy={privacy} householdId={householdId} role={role} />}
      </main>

      {/*
        The bottom bar, on phones only.
        
        Every native finance app puts navigation here and they are right to:
        a thumb reaches the bottom of a phone and does not reach the top. It
        also lets the strip above it disappear on narrow screens, which is
        where the two rows of chrome came from in the first place.
        
        A group of buttons with aria-pressed rather than a tablist, for the same
        reason the top strip is: an incomplete ARIA tab pattern announces a
        promise it does not keep. The nav is the landmark and the group inside
        it is the control, because a nav may not carry the role of group
        (axe: aria-allowed-role): the role had been put on the landmark itself,
        which replaced the landmark and left a phone with no navigation region.
        The group is `contents`, so its buttons stay flex items of the bar and
        the layout is as it was. Profile and Settings stay in the account menu;
        five destinations in a bar is one more than a thumb can aim at.
      */}
      <nav className="bottom-nav hide-wide" aria-label="Screens">
        <div className="contents" role="group" aria-label="Screen">
          {SCREENS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={isPressed(id)}
              aria-current={isPressed(id) ? 'page' : undefined}
              onClick={() => {
                setScreen(id);
                // Back to the top: arriving halfway down a screen you have not
                // seen before is disorienting, and the bar is most used to
                // start something rather than to resume it.
                window.scrollTo({ top: 0 });
              }}
            >
              <span aria-hidden="true" className="bottom-nav-glyph">
                {id in NAV_GLYPHS && <NavGlyph screen={id as keyof typeof NAV_GLYPHS} />}
              </span>
              <span>{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

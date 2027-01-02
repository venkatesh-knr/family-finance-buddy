/**
 * The public home page (docs/design/home-page.md; roadmap 4.19): what a signed-out visitor sees first. It reads and writes
 * nothing, and the only ways on from it are Sign in and I have an invite.
 *
 * Its own lazy chunk (HP-I15), with its own stylesheet and heading font. The design is the prototype beside the document;
 * what waits for PR 3 (the sample app, the calculator, the pages and the links to them) is not here yet.
 */

import '@fontsource/outfit/latin-500.css';
import '@fontsource/outfit/latin-600.css';
import '@fontsource/outfit/latin-700.css';
import './home.css';
import { useCallback, useEffect, useRef, useState } from 'react';
import { homeSection } from '../../app/publicRoute.ts';
import { Calculator } from './Calculator.tsx';
import { PAGES, type LivePageId } from './pageList.ts';
import { LIVE_PAGES } from './pages.tsx';
import { SampleApp } from './SampleApp.tsx';
import markOnForest from '../../ui/brand/famfinast-mark-on-forest.svg';
import wordmarkOnForest from '../../ui/brand/famfinast-wordmark-on-forest.svg';
import { Icon, Leaf, PROMISES, type IconName } from './art.tsx';
import { ENTRIES, EVENTS, HOLDINGS, NET_WORTH, PRIVATE, lakh, rupees } from './sample.ts';
import { CalendarPanel, EntriesPanel, GainsPanel, HoldingsPanel, HomePanel, PhoneOverview, PoliciesPanel, ProjectionPanel } from './panels.tsx';

const NAV = [
  ['features', 'Features'],
  ['how', 'How it works'],
  ['safe', 'Security'],
  ['pricing', 'Pricing'],
  ['faq', 'FAQ'],
] as const;

const still = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Scrolls to a section and puts the keyboard there, as a plain in-page link would: the next Tab is inside it. */
const toSection = (id: string, behavior: ScrollBehavior): void => {
  const section = document.getElementById(`hp-${id}`);
  if (section === null) return;
  section.tabIndex = -1;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ behavior });
};

/** A link to a part of this page: the address changes, so Back returns, and pressing it again still scrolls. */
function SectionLink({ id, children, onGo, className }: { id: string; children: React.ReactNode; onGo?: () => void; className?: string }) {
  return (
    <a
      className={className}
      href={`#/home?section=${id}`}
      onClick={() => {
        onGo?.();
        toSection(id, still() ? 'auto' : 'smooth');
      }}
    >
      {children}
    </a>
  );
}

function Logo() {
  return (
    <a className="hp-logo" href="#/home" aria-label="famfinast home" onClick={() => { window.scrollTo({ top: 0 }); }}>
      <img className="hp-logo-mark" src={markOnForest} alt="" />
      <i />
      <img className="hp-logo-word" src={wordmarkOnForest} alt="" />
    </a>
  );
}

function Header() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      menu.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);
  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);
  return (
    <header className={scrolled ? 'hp-header is-scrolled' : 'hp-header'}>
      <div className="hp-header-in">
        <Logo />
        <button ref={menu} type="button" className="hp-menu" aria-label="Menu" aria-expanded={open} aria-controls="hp-nav" onClick={() => { setOpen((o) => !o); }}>
          <svg width="20" height="14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M1 2h18M1 12h18" />
          </svg>
        </button>
        <nav id="hp-nav" aria-label="Main" className={open ? 'hp-nav is-open' : 'hp-nav'}>
          {NAV.map(([id, label]) => (
            <SectionLink key={id} id={id} onGo={() => { setOpen(false); }}>
              {label}
            </SectionLink>
          ))}
          <a href="#/sign-in">Sign in</a>
        </nav>
        <a className="hp-btn" href="#/join">
          I have an invite
        </a>
      </div>
    </header>
  );
}

/** The opening. The phone leans a little after the pointer; the Web Animations API sets no style attribute (HP-I8). */
function Hero() {
  const phone = useRef<HTMLDivElement>(null);
  const lean = useCallback((event: React.PointerEvent) => {
    if (event.pointerType === 'touch' || still()) return;
    const x = event.clientX / window.innerWidth - 0.5;
    const y = event.clientY / window.innerHeight - 0.5;
    phone.current?.animate({ transform: `rotateY(${String(x * 12)}deg) rotateX(${String(-y * 8)}deg)` }, { duration: 250, fill: 'forwards', easing: 'ease-out' });
  }, []);
  return (
    <section className="hp-hero hp-band hp-deep" onPointerMove={lean}>
      <div className="hp-in hp-hero-grid">
        <div>
          <h1>Your family’s money, in one private place</h1>
          <p className="hp-lead">Spending, investments, property, insurance and tax, together. Each person decides what the family sees and what stays their own.</p>
          <div className="hp-actions">
            <a className="hp-btn" href="#/join">
              I have an invite
            </a>
            <SectionLink id="try" className="hp-btn is-quiet">
              Try the sample
            </SectionLink>
          </div>
          <small className="hp-hero-note">No bank passwords. No ads. Works on phone, tablet and computer.</small>
        </div>
        <div className="hp-stage">
          <Leaf className="hp-leaf" />
          <div className="hp-lean" ref={phone}>
            <PhoneOverview />
          </div>
          <div className="hp-chip is-left" aria-hidden="true">
            <b>Policy renews in {EVENTS[2].inDays} days</b>Term cover, Arjun
          </div>
          <div className="hp-chip is-right" aria-hidden="true">
            <b>Statement read</b>On this device only
          </div>
        </div>
      </div>
    </section>
  );
}

const PROMISED: readonly (readonly [IconName, string])[] = [
  ['key', 'We never ask for a bank or broker password'],
  ['sms', 'We never read your SMS or email'],
  ['ad', 'No ads, no commissions, no tracking'],
  ['device', 'Statements are read on your own device'],
];

const FEATURES: readonly { readonly title: string; readonly text: string; readonly panel: React.ReactNode }[] = [
  { title: 'Spending and income', text: 'Type an entry in seconds, or read a bank or card statement on your device and keep only the lines you approve.', panel: <EntriesPanel /> },
  { title: 'Investments', text: 'Mutual funds, Indian and US shares, ETFs, deposits, PPF, EPF, NPS and gold, with what each cost and what it is worth.', panel: <HoldingsPanel /> },
  { title: 'Property and loans', text: 'What the home is worth, what it cost you, and what is still owed on the loan.', panel: <HomePanel /> },
  { title: 'Insurance', text: 'Every policy, who it covers and when it renews, and whether life cover meets the suggested figure.', panel: <PoliciesPanel /> },
  { title: 'Tax', text: 'Income tax and capital gains worked out from your own entries, with the rules and their dates shown.', panel: <GainsPanel /> },
  { title: 'Calendar', text: 'Renewals, maturities, loan payments and card bills in one list, so nothing arrives as a surprise.', panel: <CalendarPanel /> },
  { title: 'Independence', text: 'How many years of spending you have put away, and what changes the date.', panel: <ProjectionPanel /> },
];

function Features() {
  const [on, setOn] = useState(0);
  return (
    <section className="hp-band hp-raised" id="hp-features">
      <div className="hp-in">
        <h2>Everything a household keeps track of</h2>
        <ul className="hp-features">
          {FEATURES.map((f, i) => (
            <li key={f.title} className={i === on ? 'is-on' : ''}>
              <button type="button" aria-expanded={i === on} onClick={() => { setOn(i); }}>
                {f.title}
              </button>
              {i === on && (
                <div className="hp-feature">
                  <p>{f.text}</p>
                  {f.panel}
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

const PEOPLE = [
  { name: 'Meera', role: 'Owner' },
  { name: 'Arjun', role: 'Partner' },
  { name: 'Asha', role: 'Contributor' },
] as const;

/** What each person is shown, by the app's own rules: Meera, Arjun, Asha in that order. */
const SEEN: readonly { readonly what: string; readonly value: string; readonly by: readonly [boolean, boolean, boolean] }[] = [
  // A contributor's Summary shows what the household holds, so all three see this one.
  { what: 'All holdings together', value: lakh(NET_WORTH.holdings), by: [true, true, true] },
  { what: 'Shared groceries, by Meera', value: rupees(ENTRIES[1].amount), by: [true, true, false] },
  { what: 'Arjun’s shared fund', value: lakh(HOLDINGS[1].value), by: [true, true, false] },
  { what: 'Asha’s shares', value: lakh(HOLDINGS[6].value), by: [true, true, true] },
  { what: 'Gift for Arjun, private to Meera', value: rupees(PRIVATE.gift), by: [true, false, false] },
  { what: 'Asha’s private spending', value: rupees(PRIVATE.ashaSpending), by: [false, false, true] },
];

function Family() {
  const [who, setWho] = useState(0);
  const person = PEOPLE[who] ?? PEOPLE[0];
  return (
    <section className="hp-band" id="hp-family">
      <div className="hp-in">
        <h2>Shared where you want it, private where you don’t</h2>
        <p className="hp-lead">Everyone signs in as themselves. Pick a person to see what the app shows them.</p>
        <div className="hp-people" role="group" aria-label="Family member">
          {PEOPLE.map((p, i) => (
            <button key={p.name} type="button" aria-pressed={i === who} onClick={() => { setWho(i); }}>
              <i className={`hp-person-${String(i)}`} aria-hidden="true">
                {p.name[0]}
              </i>
              <span>
                <b>{p.name}</b>
                <small>{p.role}</small>
              </span>
            </button>
          ))}
        </div>
        <ul className="hp-sees" aria-live="polite">
          {SEEN.map((row) => {
            const shown = row.by[who] ?? false;
            return (
              <li key={row.what} className={shown ? '' : 'is-hidden'}>
                <span>{row.what}</span>
                {/* A figure that is not shown is not in the page: a made-up stand-in is blurred in its place. */}
                {shown ? <b>{row.value}</b> : <b aria-hidden="true">₹0,000</b>}
                <em>{shown ? `${person.name} sees this` : `Not shown to ${person.name}`}</em>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

const STEPS: readonly (readonly [IconName, string, string])[] = [
  ['home', 'Set up your household', 'Sign in with a password and your authenticator app, then invite the family. Each person gets their own sign-in.'],
  ['add', 'Bring in what you have', 'Type it, or open a bank, fund or broker statement. It is read on your device and you approve what is saved.'],
  ['see', 'See it together', 'One place for the month, the investments and what is coming due. Close each month and watch the year build.'],
];

function How() {
  return (
    <section className="hp-band hp-raised" id="hp-how">
      <div className="hp-in">
        <h2>Set up in an evening, useful from the first month</h2>
        <ol className="hp-steps">
          {STEPS.map(([icon, title, text]) => (
            <li key={title}>
              <i>
                <Icon name={icon} />
              </i>
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Security() {
  const [on, setOn] = useState(0);
  const promise = PROMISES[on];
  return (
    <section className="hp-band hp-deep hp-security" id="hp-safe">
      <div className="hp-in">
        <h2>Built so there is less to trust</h2>
        <p className="hp-lead">The safest thing to hold is the thing we never ask for. Tap a promise to see how it works.</p>
        <div className="hp-security-grid">
          <div className="hp-promises">
            {PROMISES.map((p, i) => (
              <button key={p.title} type="button" aria-pressed={i === on} onClick={() => { setOn(i); }}>
                {p.title}
              </button>
            ))}
          </div>
          {promise !== undefined && (
            <div className="hp-proof" aria-live="polite">
              {promise.picture}
              <h3>{promise.title}</h3>
              <p>{promise.text}</p>
            </div>
          )}
        </div>
        <p className="hp-more">
          <a href="#/security">Read the full security page</a>
        </p>
      </div>
    </section>
  );
}

function Plan({ name, price, when, items, family }: { name: string; price: string; when: string; items: readonly (readonly [string, boolean?])[]; family?: boolean }) {
  return (
    <div className={family === true ? 'hp-plan is-family hp-deep' : 'hp-plan'}>
      <h3>{name}</h3>
      <div className="hp-price">{price}</div>
      <small>{when}</small>
      <ul>
        {items.map(([text, coming]) => (
          <li key={text}>
            <Icon name="tick" size={18} />
            <span>
              {text}
              {coming === true && <span className="hp-soon">Coming</span>}
            </span>
          </li>
        ))}
      </ul>
      <a className={family === true ? 'hp-btn' : 'hp-btn is-quiet'} href="#/join">
        I have an invite
      </a>
    </div>
  );
}

function Pricing() {
  const [yearly, setYearly] = useState(false);
  return (
    <section className="hp-band" id="hp-pricing">
      <div className="hp-in">
        <h2>One price for the whole household</h2>
        <p className="hp-lead">Not per person. We will earn from subscriptions, never from selling you investments.</p>
        <p className="hp-fine">Plans, the member limit and billing are planned for launch. Nothing is charged today.</p>
        <div className="hp-billing" role="group" aria-label="Billing">
          <button type="button" aria-pressed={!yearly} onClick={() => { setYearly(false); }}>
            Monthly
          </button>
          <button type="button" aria-pressed={yearly} onClick={() => { setYearly(true); }}>
            Yearly
          </button>
        </div>
        <div className="hp-plans">
          <Plan name="Free" price="₹0" when="For getting started" items={[['One household, up to two members'], ['Spending and holdings, typed in'], ['Overview of what you own and owe'], ['Goals', true]]} />
          <Plan
            family
            name="Family"
            price="Price to be announced"
            when={`${yearly ? 'One payment a year' : 'Paid each month'}, for the whole household`}
            items={[['Everything in Free, for more members'], ['Bank, card, fund and broker statements'], ['Income tax and capital gains'], ['Reports and downloads'], ['A free trial, with no payment details asked', true]]}
          />
        </div>
      </div>
    </section>
  );
}

const QUESTIONS: readonly (readonly [string, string])[] = [
  ['Do you connect to my bank?', 'No. You type entries or open a statement on your own device. We never ask for a bank or broker password.'],
  ['Can my family see everything I enter?', 'Only what you share. An entry marked private can be opened by you alone, and not by the household’s owner.'],
  ['Is this investment advice?', 'No. The app shows your own figures and calculations with their assumptions. It never tells you what to buy or sell, and we earn nothing from your investments.'],
  ['Where is my data kept?', 'The live database is in Mumbai. The security page also says what we cannot promise.'],
  ['What if I lose my phone?', 'Use one of the ten recovery codes you were given when you set up sign-in, then add a new authenticator.'],
  ['Which files can it read?', 'Statements from supported banks and cards, mutual fund account statements, and files from Zerodha and INDmoney.'],
  ['Can I take my data out?', 'Yes. You can download reports as a workbook, and your investments as one file.'],
  ['Does it work offline?', 'It needs a connection to read and save. You can add it to your home screen like an app.'],
  ['What happens if I stop paying?', 'You would still be able to read and export everything. Only new entries would stop. This is the plan for launch, and the terms will state it.'],
];

function Questions() {
  return (
    <section className="hp-band hp-raised" id="hp-faq">
      <div className="hp-in hp-faq">
        <h2>Questions people ask</h2>
        <div>
          {QUESTIONS.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

/** `page` is the live page to show, or null for the home page itself. */
export function HomePage({ page }: { page: LivePageId | null }) {
  const Page = page === null ? null : LIVE_PAGES[page];
  // The tab is named for the page, and gets its own name back on leaving.
  useEffect(() => {
    const named = PAGES.find((p) => p.id === page);
    if (named === undefined) return;
    const before = document.title;
    document.title = `${named.title} · famfinast`;
    return () => {
      document.title = before;
    };
  }, [page]);
  // Where the reader was on the home page, to come back to after a page.
  const left = useRef(0);
  const article = useRef<HTMLElement>(null);
  useEffect(() => {
    if (page !== null) return;
    const remember = () => {
      left.current = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => {
      window.removeEventListener('scroll', remember);
    };
  }, [page]);
  // A section named in the address is scrolled to: on arrival, and when Back or a link changes it. A page starts at its
  // top with the keyboard in it.
  useEffect(() => {
    const go = (behavior: ScrollBehavior) => {
      const section = homeSection(window.location.hash);
      if (section !== null) toSection(section, behavior);
      else if (page !== null) {
        window.scrollTo({ top: 0 });
        article.current?.focus({ preventScroll: true });
      } else window.scrollTo({ top: left.current });
    };
    go('auto');
    const onHash = () => {
      go(still() ? 'auto' : 'smooth');
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
    };
  }, [page]);

  return (
    <div className="hp">
      <Header />
      <main>
        {Page !== null ? (
          <article className="hp-page" ref={article} tabIndex={-1}>
            <a className="hp-page-back" href="#/home" onClick={() => { left.current = 0; }}>
              ← Home
            </a>
            <Page />
          </article>
        ) : (
          <>
        <Hero />
        <section className="hp-strip" aria-label="What we promise">
          <ul className="hp-in">
            {PROMISED.map(([icon, text]) => (
              <li key={text}>
                <Icon name={icon} />
                {text}
              </li>
            ))}
          </ul>
        </section>
        <SampleApp />
        <Features />
        <Family />
        <How />
        <Calculator />
        <Security />
        <Pricing />
        <Questions />
        <section className="hp-band hp-end hp-deep">
          <Leaf className="hp-end-leaf" />
          <div className="hp-in">
            <h2>
              Start with one month.
              <br />
              See where it all goes.
            </h2>
            <div className="hp-actions">
              <a className="hp-btn" href="#/join">
                I have an invite
              </a>
              <a className="hp-btn is-quiet" href="#/sign-in">
                Sign in
              </a>
            </div>
          </div>
        </section>
          </>
        )}
      </main>
      <footer className="hp-footer">
        <div className="hp-in">
          <div className="hp-footer-grid">
            <div>
              <Logo />
              <p>Calculations with their assumptions shown. Not investment, tax or legal advice.</p>
            </div>
            <div>
              <h3>Product</h3>
              {NAV.filter(([id]) => id !== 'safe').map(([id, label]) => (
                <SectionLink key={id} id={id}>
                  {label}
                </SectionLink>
              ))}
            </div>
            <div>
              <h3>Trust and company</h3>
              {PAGES.filter((p) => p.live).map((p) => (
                <a key={p.id} href={`#/${p.id}`}>
                  {p.id === 'about' ? 'About' : p.title}
                </a>
              ))}
            </div>
            <div>
              <h3>Your household</h3>
              <a href="#/sign-in">Sign in</a>
              <a href="#/join">I have an invite</a>
            </div>
          </div>
          <hr />
          <p>© 2027 famfinast. No cookies for tracking, no analytics.</p>
        </div>
      </footer>
    </div>
  );
}

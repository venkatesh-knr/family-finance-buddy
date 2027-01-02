/**
 * The small working sample (docs/design/home-page.md section 7): the sample family's app, with its tabs, a holding's own
 * page and the screens under More. Everything is drawn from sample.ts and kept in this component's own state: it reads
 * nothing, sends nothing, and never mounts a screen of the app.
 */

import { useRef, useState } from 'react';
import { fireProgress } from '../../domain/fire.ts';
import { money } from '../../lib/money.ts';
import { Icon, type IconName } from './art.tsx';
import { CLASS_ICONS, DONUT, Donut, Figure, Panel, Row } from './panels.tsx';
import {
  ABROAD,
  ABROAD_HOLDINGS,
  ALLOWANCE_LEFT,
  CATEGORIES,
  CATEGORY_SPEND,
  CATEGORY_SPEND_MINE,
  CLASSES,
  COVER,
  ENTRIES,
  EVENTS,
  FIRE,
  GAINS,
  HOLDINGS,
  HOLDING_PAGES,
  HOME,
  INVESTED_MINE,
  MINE_WORTH_CHANGE,
  MONEY_IN,
  MONTH,
  NET_WORTH,
  POLICIES,
  SALES,
  SUGGESTED_COVER,
  WORTH_CHANGE,
  YEAR_SPLIT,
  crore,
  crore2,
  lakh,
  rupees,
  sampleProjection,
} from './sample.ts';

type Screen = 'overview' | 'money' | 'holdings' | 'fire' | 'more' | 'holding' | 'calendar' | 'tax' | 'insurance' | 'property';

const TABS = [
  ['overview', 'Overview'],
  ['money', 'Money'],
  ['holdings', 'Holdings'],
  ['fire', 'FIRE'],
  ['more', 'More'],
] as const;

const TITLES: Record<Screen, string> = { overview: 'Overview', money: 'Money', holdings: 'Holdings', fire: 'FIRE', more: 'More', holding: 'Holdings', calendar: 'Calendar', tax: 'Tax', insurance: 'Insurance', property: 'Property' };

const tabOf = (screen: Screen): Screen => (screen === 'holding' ? 'holdings' : ['calendar', 'tax', 'insurance', 'property'].includes(screen) ? 'more' : screen);

const QUESTIONS: readonly (readonly [string, Screen])[] = [
  ['Where did December go?', 'money'],
  ['What do we own, and what do we owe?', 'overview'],
  ['How is one fund doing?', 'holding'],
  ['What has to be paid this week?', 'calendar'],
  ['When could we stop working?', 'fire'],
  ['Is the family covered?', 'insurance'],
];

interface State {
  readonly screen: Screen;
  readonly mine: boolean;
  readonly hidden: boolean;
  readonly category: number | null;
  readonly holding: number;
  readonly monthly: number;
}

const START: State = { screen: 'money', mine: false, hidden: false, category: null, holding: 0, monthly: FIRE.monthly };

const STEP = 10_000;

type Mask = (value: string) => string;
type Go = (change: Partial<State>) => void;
interface Props {
  readonly state: State;
  readonly mask: Mask;
  readonly go: Go;
}

const total = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
const dollars = (n: number) => `$${n.toLocaleString('en-US')}`;

const holdingsOf = (mine: boolean) => HOLDINGS.map((h, index) => ({ ...h, index })).filter((h) => !mine || h.who === 'Meera');
const classTotals = (mine: boolean) => CLASSES.map((_, i) => total(holdingsOf(mine).filter((h) => h.group === i).map((h) => h.value)));

function Lift({ label, value, note, children }: { label: string; value: string; note?: string; children?: React.ReactNode }) {
  return (
    <div className="hp-lift">
      <small>{label}</small>
      <b>{value}</b>
      {note !== undefined && <small>{note}</small>}
      {children}
    </div>
  );
}

/** A thin proportional strip. Drawn in SVG: a width set in a style attribute would need the policy loosened. */
function Strip({ parts }: { parts: readonly (readonly [number, string])[] }) {
  const sum = total(parts.map(([n]) => n));
  let before = 0;
  return (
    <svg className="hp-strip-bar" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
      {parts.map(([n, fill]) => {
        const width = (n / sum) * 100;
        const rect = <rect key={fill} x={before} y="0" width={Math.max(0, width - 0.6)} height="4" fill={fill} />;
        before += width;
        return rect;
      })}
    </svg>
  );
}

const EVENT_TONES = { home: 6, incoming: 1, policy: 3, outgoing: 2, deposit: 2 } as const;
const CATEGORY_TONES = { cart: 1, book: 0, health: 4, bill: 2, car: 5, cup: 6 } as const;

function Events({ from = 0, to, mask }: { from?: number; to: number; mask: Mask }) {
  return (
    <>
      {EVENTS.slice(from, to).map((e) => (
        <Row key={e.what} icon={e.icon} tone={EVENT_TONES[e.icon]} name={e.what} what={`${e.day} · ${e.note}`} value={mask(rupees(e.amount))} note={`in ${String(e.inDays)} days`} />
      ))}
    </>
  );
}

function Overview({ state, mask, go }: Props) {
  const { mine } = state;
  const classes = classTotals(mine);
  const held = total(classes);
  return (
    <>
      <Lift
        label={mine ? 'Your holdings' : 'Household net worth'}
        value={mask(lakh(mine ? held : NET_WORTH.worth))}
        note={mine ? 'The home and its loan are shared' : `Owned ${mask(lakh(NET_WORTH.owned))} · owed ${mask(lakh(NET_WORTH.owed))}`}
      >
        <em>▲ {mask(lakh(mine ? MINE_WORTH_CHANGE : WORTH_CHANGE))} this month</em>
      </Lift>
      <div className="hp-two">
        <Panel>
          <small>India</small>
          <strong>{mask(lakh(held))}</strong>
          <small>holdings</small>
        </Panel>
        <Panel>
          <small>Abroad</small>
          <strong>{mask(dollars(mine ? ABROAD_HOLDINGS[0].dollars : ABROAD.dollars))}</strong>
          <small>kept in dollars</small>
        </Panel>
      </div>
      <Panel title="Allocation">
        <div className="hp-allocation">
          <Donut values={classes} label={mask(lakh(held))} />
          <div>
            {CLASSES.map((name, i) => (
              <div key={name} className="hp-legend">
                <i className={`hp-tone-${String(i)}`} />
                {name}
                <b>{(((classes[i] ?? 0) / held) * 100).toFixed(0)}%</b>
              </div>
            ))}
          </div>
        </div>
      </Panel>
      <Panel title="To fix" aside="2">
        <div className="hp-note">
          <b>Check:</b> the car policy has no renewal date, so nothing will remind you.
        </div>
        <div className="hp-note">
          <b>Check:</b> November is not closed, so its savings are not final.
        </div>
      </Panel>
      <Panel title="Coming up">
        <Events to={2} mask={mask} />
        <button type="button" className="hp-link" onClick={() => { go({ screen: 'calendar' }); }}>
          See the calendar
        </button>
      </Panel>
    </>
  );
}

function Money({ state, mask, go }: Props) {
  const { mine, category } = state;
  const byCategory = mine ? CATEGORY_SPEND_MINE : CATEGORY_SPEND;
  const cameIn = mine ? MONEY_IN[0].amount : MONTH.cameIn;
  const spent = total(byCategory);
  const invested = mine ? INVESTED_MINE : MONTH.invested;
  const left = cameIn - spent;
  const chosen = category === null ? undefined : CATEGORIES[category];
  const entries = ENTRIES.filter((e) => (!mine || e.who === 'Meera') && (chosen === undefined || e.category === chosen)).slice(0, chosen === undefined ? 6 : 9);
  const key = [
    ['Spent', spent, 'spent'],
    ['Invested', invested, 'invested'],
    ['In the bank', left - invested, 'bank'],
  ] as const;
  return (
    <>
      <Lift label="Saved in December" value={mask(rupees(left))} note={`${String(Math.round((left / cameIn) * 100))}% of ${mask(rupees(cameIn))} that came in`}>
        <Strip parts={[[spent, '#FF9184'], [invested, '#C9E35A'], [left - invested, '#F6F2E4']]} />
        <div className="hp-key">
          {key.map(([label, amount, tone]) => (
            <span key={label}>
              <i className={`hp-key-${tone}`} />
              {label}
              <b>{mask(rupees(amount))}</b>
            </span>
          ))}
        </div>
      </Lift>
      <div className="hp-filter" role="group" aria-label="Category">
        <button type="button" aria-pressed={category === null} onClick={() => { go({ category: null }); }}>
          All
        </button>
        {CATEGORIES.map((name, i) =>
          (byCategory[i] ?? 0) > 0 ? (
            <button key={name} type="button" aria-pressed={category === i} onClick={() => { go({ category: i }); }}>
              {name}
            </button>
          ) : null,
        )}
      </div>
      <Panel title={chosen === undefined ? 'Latest entries' : `${chosen}, latest`} {...(category === null ? {} : { aside: `${mask(rupees(byCategory[category] ?? 0))} in December` })}>
        {entries.map((e) => (
          <Row key={e.what} icon={e.icon} tone={CATEGORY_TONES[e.icon]} name={e.what} what={`${e.day} · ${e.who}${e.private ? ' · private' : ''}`} value={mask(rupees(e.amount))} note={e.category} />
        ))}
      </Panel>
      {category === null && (
        <Panel title="Money in">
          {MONEY_IN.filter((m) => !mine || m.who === 'Meera').map((m) => (
            <Row key={m.who} icon="add" tone={1} name="Salary" what={`1 Dec · ${m.who}`} value={mask(rupees(m.amount))} />
          ))}
        </Panel>
      )}
    </>
  );
}

const ON_DARK = ['#8FA2FF', '#9BEBD3', '#EDBA52', '#C7A6F2'] as const;

function Holdings({ state, mask, go }: Props) {
  const { mine } = state;
  const rows = holdingsOf(mine);
  const classes = classTotals(mine);
  return (
    <>
      <Lift label={mine ? 'Your holdings' : 'Household holdings'} value={mask(lakh(total(classes)))} note={`and ${mask(dollars(mine ? ABROAD_HOLDINGS[0].dollars : ABROAD.dollars))} abroad · as of 31 Dec`}>
        <Strip parts={classes.map((n, i) => [n, ON_DARK[i] ?? ON_DARK[0]] as const)} />
      </Lift>
      {CLASSES.map((name, i) => (
        <Panel key={name} title={name} aside={mask(lakh(classes[i] ?? 0))}>
          {rows
            .filter((h) => h.group === i)
            .map((h) => {
              const gain = h.cost === null ? null : (h.value / h.cost - 1) * 100;
              return (
                <Row
                  key={h.name}
                  icon={CLASS_ICONS[h.group]}
                  tone={h.group}
                  name={h.name}
                  what={`${h.who} · ${h.detail}`}
                  value={mask(lakh(h.value))}
                  note={gain === null ? 'balance' : `${gain >= 0 ? '▲' : '▼'} ${Math.abs(gain).toFixed(1)}%`}
                  {...(gain === null ? {} : { noteTone: gain >= 0 ? ('up' as const) : ('down' as const) })}
                  onPress={() => { go({ screen: 'holding', holding: h.index }); }}
                />
              );
            })}
        </Panel>
      ))}
      <Panel title="Abroad" aside="in dollars">
        {ABROAD_HOLDINGS.filter((h) => !mine || h.who === 'Meera').map((h) => (
          <Row key={h.name} icon={h.icon} tone={h.icon === 'fund' ? 0 : 1} name={h.name} what={`${h.who} · ${h.detail}`} value={mask(dollars(h.dollars))} note={`▲ ${h.up.toFixed(1)}%`} noteTone="up" />
        ))}
      </Panel>
    </>
  );
}

function Back({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button type="button" className="hp-link hp-back" onClick={onPress}>
      ‹ {label}
    </button>
  );
}

function Holding({ state, mask, go }: Props) {
  const h = HOLDINGS[state.holding] ?? HOLDINGS[0];
  const page = HOLDING_PAGES[state.holding] ?? HOLDING_PAGES[0];
  const gain = h.cost === null ? null : h.value - h.cost;
  const hide = (value: string) => (value.includes('₹') ? mask(value) : value);
  return (
    <>
      <Back label="Holdings" onPress={() => { go({ screen: 'holdings' }); }} />
      <Lift label={h.name} value={mask(lakh(h.value))} note={`${h.who} · as of 31 Dec`}>
        {gain !== null && h.cost !== null && (
          <em className={gain >= 0 ? '' : 'is-down'}>
            {gain >= 0 ? '▲' : '▼'} {mask(lakh(Math.abs(gain)))} · {Math.abs((gain / h.cost) * 100).toFixed(1)}% on cost
          </em>
        )}
      </Lift>
      <Panel title="Position">
        {h.cost !== null && <Figure label="Cost of what you hold" value={mask(lakh(h.cost))} />}
        {page?.facts.map(([label, value]) => <Figure key={label} label={label} value={hide(value)} />)}
      </Panel>
      <Panel title="Transactions" aside="latest">
        {page?.latest.map(([day, what, value]) => <Figure key={day} label={`${what} · ${day}`} value={mask(value)} />)}
      </Panel>
    </>
  );
}

function Fire({ state, mask, go }: Props) {
  const { monthly } = state;
  const { steps, reachedYear } = sampleProjection(monthly);
  const shown = steps.slice(0, reachedYear === null ? steps.length : steps.findIndex((s) => s.year === reachedYear) + 1);
  const W = 260;
  const H = 116;
  const top = Number((shown[shown.length - 1]?.target.minor ?? 1n) / 100n) * 1.1;
  const path = (pick: 'corpus' | 'target') =>
    shown
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${(4 + (i / Math.max(1, shown.length - 1)) * (W - 10)).toFixed(1)} ${(H - 18 - (Number(s[pick].minor / 100n) / top) * (H - 26)).toFixed(1)}`)
      .join('');
  const needed = FIRE.annualSpend * FIRE.multiple;
  // The app's own arithmetic, which truncates the percentage rather than rounding it up.
  const progress = fireProgress(money(BigInt(NET_WORTH.holdings) * 100n, 'INR'), money(BigInt(needed) * 100n, 'INR'));
  const percent = progress?.percent ?? 0;
  return (
    <>
      <Lift label="Financial independence" value={mask(crore2(needed))} note={`${String(FIRE.multiple)} years of spending, at today’s prices`}>
        <em>{reachedYear === null ? 'Not reached in the years shown' : `Reached in ${String(reachedYear)}`}</em>
      </Lift>
      <Panel title="Projection">
        <svg className="hp-chart" viewBox={`0 0 ${String(W)} ${String(H)}`} aria-hidden="true">
          <path d={`${path('corpus')}L${String(W - 6)} ${String(H - 18)}L4 ${String(H - 18)}Z`} fill="#DCEDE5" />
          <path d={path('corpus')} fill="none" stroke="#025F4C" strokeWidth="2.5" />
          <path d={path('target')} fill="none" stroke="#835A00" strokeWidth="2" strokeDasharray="5 4" />
          <text x="4" y={H - 3}>{shown[0]?.year}</text>
          <text x={W - 6} y={H - 3} textAnchor="end">{shown[shown.length - 1]?.year}</text>
          <text x="4" y="12" fill="#835A00">Target (dashed)</text>
          <text x="92" y="12" fill="#025F4C">Invested</text>
        </svg>
        <div className="hp-stepper">
          <button type="button" aria-label="Invest ₹10,000 less" onClick={() => { go({ monthly: Math.max(12_000, monthly - STEP) }); }}>
            −
          </button>
          <span>
            Put in each month<b>{mask(rupees(monthly))}</b>
          </span>
          <button type="button" aria-label="Invest ₹10,000 more" onClick={() => { go({ monthly: Math.min(202_000, monthly + STEP) }); }}>
            +
          </button>
        </div>
        <small>
          Assumes {FIRE.returnPct}% growth and {FIRE.inflationPct}% price rise a year. Not a forecast or advice.
        </small>
      </Panel>
      <Panel title="How far along">
        <div className="hp-allocation">
          <svg className="hp-donut" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="46" fill="none" stroke="#E8E2D5" strokeWidth="13" />
            <circle cx="60" cy="60" r="46" fill="none" stroke="#025F4C" strokeWidth="13" strokeDasharray={`${String((percent / 100) * 289)} 289`} strokeLinecap="round" transform="rotate(-90 60 60)" />
            <text x="60" y="67" textAnchor="middle" fontSize="21" fontWeight="700">
              {mask(`${String(percent)}%`)}
            </text>
          </svg>
          <div>
            <Figure label="Reached" value={mask(lakh(NET_WORTH.holdings))} />
            <Figure label="Shortfall" value={mask(crore2(Number((progress?.shortfall.minor ?? 0n) / 100n)))} />
          </div>
        </div>
      </Panel>
      <Panel title="What a year costs" aside={mask(lakh(FIRE.annualSpend))}>
        <Strip parts={YEAR_SPLIT.map(([, n], i) => [n, DONUT[[0, 2, 3][i] ?? 0] ?? DONUT[0]] as const)} />
        {YEAR_SPLIT.map(([label, share], i) => (
          <div key={label} className="hp-legend">
            <i className={`hp-tone-${String([0, 2, 3][i])}`} />
            {label}
            <b>{share}%</b>
          </div>
        ))}
      </Panel>
    </>
  );
}

const UNDER_MORE: readonly (readonly [Screen, IconName, number, string, string])[] = [
  ['calendar', 'calendar', 0, 'Calendar', 'What falls due, soonest first'],
  ['tax', 'tax', 2, 'Tax', 'Gains and allowances, 2026–27'],
  ['insurance', 'policy', 3, 'Insurance', 'Policies, and is it enough?'],
  ['property', 'home', 1, 'Property', 'The home and its loan'],
];

function More({ go }: Props) {
  return (
    <Panel>
      {UNDER_MORE.map(([screen, icon, tone, name, what]) => (
        <Row key={screen} icon={icon} tone={tone} name={name} what={what} value="›" onPress={() => { go({ screen }); }} />
      ))}
    </Panel>
  );
}

function Calendar({ mask }: Props) {
  return (
    <>
      <Panel title="The next seven days" aside="to 8 Jan">
        <div className="hp-two">
          <div>
            <small>To pay</small>
            <strong>{mask(rupees(EVENTS[0].amount))}</strong>
          </div>
          <div>
            <small>Expected</small>
            <strong>{mask(rupees(EVENTS[1].amount))}</strong>
          </div>
        </div>
        <Events to={2} mask={mask} />
      </Panel>
      <Panel title="Later">
        <Events from={2} to={EVENTS.length} mask={mask} />
      </Panel>
    </>
  );
}

function Tax({ mask }: Props) {
  return (
    <>
      <Panel title="Capital gains" aside="Meera">
        <Figure label="Long term, net" value={mask(`+${rupees(GAINS.longTerm)}`)} up />
        <Figure label="Short term, net" value={mask(`+${rupees(GAINS.shortTerm)}`)} up />
        <Figure label="Long-term allowance" value={mask(`${rupees(GAINS.longTerm)} of ${rupees(GAINS.allowance)}`)} />
        <Strip parts={[[GAINS.longTerm, '#835A00'], [ALLOWANCE_LEFT, '#E8E2D5']]} />
        <small>{mask(rupees(ALLOWANCE_LEFT))} unused. It lapses on 31 March.</small>
      </Panel>
      <Panel title="Sales this year">
        {SALES.map((s) => (
          <Row key={s.name} icon={s.icon} tone={s.icon === 'fund' ? 0 : 1} name={s.name} what={s.note} value={mask(`+${rupees(s.gain)}`)} valueTone="up" note={s.term} />
        ))}
      </Panel>
      <small className="hp-aside">A working paper, not a filing. Have your accountant check it.</small>
    </>
  );
}

function Insurance({ mask }: Props) {
  return (
    <>
      <Lift label="Is the household covered?" value="No gap" note={`Term cover ${mask(crore(COVER.termCover))} · suggested ${mask(lakh(SUGGESTED_COVER))}`} />
      <Panel title="How it is worked out">
        <Figure label="Still owed on loans" value={mask(lakh(NET_WORTH.owed))} />
        <Figure label={`${String(COVER.years)} years of spending`} value={mask(crore2(COVER.years * FIRE.annualSpend))} />
        <Figure label="Less what you hold" value={mask(`−${lakh(NET_WORTH.holdings)}`)} />
        <Figure label="Suggested cover" value={mask(lakh(SUGGESTED_COVER))} />
        <small>A calculation, not advice.</small>
      </Panel>
      <Panel title="Policies" aside={String(POLICIES.length)}>
        {POLICIES.map((p) => (
          <Row key={p.name} icon="policy" tone={3} name={p.name} what={p.what} value={mask(p.cover >= 10_000_000 ? crore(p.cover) : `₹${String(p.cover / 100_000)}L`)} note={mask(`${rupees(p.premium)} a year`)} />
        ))}
      </Panel>
    </>
  );
}

function Property({ mask }: Props) {
  return (
    <>
      <Lift label="Home · estimated value" value={mask(lakh(HOME.value))} note={`${mask(lakh(HOME.value - HOME.loanLeft))} after the loan · valued Nov 2026`} />
      <Panel>
        <Figure label="Cost, with stamp duty" value={mask(lakh(HOME.cost))} />
        <Figure label="Work done" value={mask(lakh(HOME.work))} />
        <Figure label="Up since bought" value={mask(`▲ ${lakh(HOME.upSinceBought)}`)} up />
        <Figure label="Loan left" value={mask(lakh(HOME.loanLeft))} />
      </Panel>
      <small className="hp-aside">An estimate the family entered, not a market price.</small>
    </>
  );
}

const BODY: Record<Screen, (props: Props) => React.ReactNode> = {
  overview: Overview,
  money: Money,
  holdings: Holdings,
  holding: Holding,
  fire: Fire,
  more: More,
  calendar: Calendar,
  tax: Tax,
  insurance: Insurance,
  property: Property,
};

export function SampleApp() {
  const [state, setState] = useState<State>(START);
  const body = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLDivElement>(null);
  const mask: Mask = (value) => (state.hidden ? '••••' : value);

  // A new screen starts at its top, with the keyboard in it: the control that was pressed may be gone.
  const go: Go = (change) => {
    const moved = change.screen !== undefined && change.screen !== state.screen;
    setState((was) => ({ ...was, ...change }));
    if (moved && body.current !== null) {
      body.current.scrollTop = 0;
      body.current.focus({ preventScroll: true });
    }
  };

  const ask = (screen: Screen) => {
    setState((was) => ({ ...was, screen, mine: false, category: null, holding: 0 }));
    if (body.current !== null) body.current.scrollTop = 0;
    if (window.matchMedia('(max-width: 60rem)').matches) phone.current?.scrollIntoView({ block: 'center' });
  };

  const Body = BODY[state.screen];
  const under = tabOf(state.screen) === 'more' && state.screen !== 'more';
  const scoped = ['overview', 'money', 'holdings'].includes(state.screen);

  return (
    <section className="hp-band hp-try" id="hp-try">
      <div className="hp-in hp-try-grid">
        <div>
          <h2>Have a look around first</h2>
          <p className="hp-lead">This is a small working sample. Ask it something, or use it like the app: tap the tabs, scroll, open a holding, filter the month and hide the amounts.</p>
          <div className="hp-asks" role="group" aria-label="Questions to ask the sample">
            {QUESTIONS.map(([question, screen]) => (
              <button key={question} type="button" aria-pressed={state.screen === screen} onClick={() => { ask(screen); }}>
                {question}
                <span aria-hidden="true">→</span>
              </button>
            ))}
          </div>
          <p className="hp-fine">A made-up family and made-up figures.</p>
        </div>
        <div className="hp-phone hp-sample" ref={phone}>
          <div className="hp-screen">
            <div className="hp-bar">
              <span>{TITLES[state.screen]}</span>
              <button type="button" aria-label={state.hidden ? 'Show amounts' : 'Hide amounts'} onClick={() => { go({ hidden: !state.hidden }); }}>
                <Icon name={state.hidden ? 'eyeOff' : 'eye'} size={20} />
              </button>
            </div>
            <div className="hp-body" ref={body} tabIndex={0} role="region" aria-label="Sample app screen">
              {scoped && (
                <div className="hp-scope">
                  {(['Household', 'Mine'] as const).map((label, i) => (
                    <button key={label} type="button" aria-pressed={state.mine === (i === 1)} onClick={() => { go({ mine: i === 1, category: null }); }}>
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {under && <Back label="More" onPress={() => { go({ screen: 'more' }); }} />}
              <Body state={state} mask={mask} go={go} />
            </div>
            <div className="hp-tabs">
              {TABS.map(([screen, label]) => (
                <button key={screen} type="button" aria-pressed={tabOf(state.screen) === screen} onClick={() => { go({ screen, category: null }); }}>
                  <i />
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Small pictures of the app's screens, drawn from the sample family (sample.ts). They are illustrations: nothing in them
 * is pressable and none of them is a screen of the app, which is what keeps the home page from reading anything (HP-I6).
 */

import { Icon, type IconName } from './art.tsx';
import {
  ABROAD,
  ALLOWANCE_LEFT,
  COVER,
  FIRE,
  GAINS,
  POLICIES,
  SUGGESTED_COVER,
  WORTH_CHANGE,
  crore,
  CLASSES,
  ENTRIES,
  EVENTS,
  HOLDINGS,
  HOME,
  MONTH,
  NET_WORTH,
  byClass,
  lakh,
  rupees,
  sampleProjection,
  type SampleHolding,
} from './sample.ts';

export const CLASS_ICONS = ['fund', 'share', 'deposit', 'retirement'] as const;

export function Panel({ title, aside, children }: { title?: string; aside?: string; children: React.ReactNode }) {
  return (
    <div className="hp-panel">
      {title !== undefined && (
        <div className="hp-panel-title">
          <span>{title}</span>
          {aside !== undefined && <small>{aside}</small>}
        </div>
      )}
      {children}
    </div>
  );
}

export function Row({ icon, tone, name, what, value, note, noteTone, valueTone, onPress }: { icon: IconName; tone: number; name: string; what: string; value: string; note?: string; noteTone?: 'up' | 'down'; valueTone?: 'up'; onPress?: () => void }) {
  const inside = (
    <>
      <i className={`hp-tile hp-tint-${String(tone)}`}>
        <Icon name={icon} size={19} />
      </i>
      <span>
        <b>{name}</b>
        <small>{what}</small>
      </span>
      <span className="hp-right">
        <b className={valueTone === undefined ? '' : `hp-${valueTone}`}>{value}</b>
        {note !== undefined && <small className={noteTone === undefined ? '' : `hp-${noteTone}`}>{note}</small>}
      </span>
    </>
  );
  return onPress === undefined ? (
    <div className="hp-row">{inside}</div>
  ) : (
    <button type="button" className="hp-row" onClick={onPress}>
      {inside}
    </button>
  );
}

export function Figure({ label, value, up }: { label: string; value: string; up?: boolean }) {
  return (
    <div className="hp-figure">
      <span>{label}</span>
      <b className={up === true ? 'hp-up' : ''}>{value}</b>
    </div>
  );
}

function holdingRow(h: SampleHolding) {
  const gain = h.cost === null ? null : (h.value / h.cost - 1) * 100;
  return (
    <Row
      key={h.name}
      icon={CLASS_ICONS[h.group]}
      tone={h.group}
      name={h.name}
      what={`${h.who} · ${h.detail}`}
      value={lakh(h.value)}
      note={gain === null ? 'balance' : `${gain >= 0 ? '▲' : '▼'} ${Math.abs(gain).toFixed(1)}%`}
      {...(gain === null ? {} : { noteTone: gain >= 0 ? ('up' as const) : ('down' as const) })}
    />
  );
}

export function EntriesPanel() {
  return (
    <Panel title="December" aside={`${rupees(MONTH.spent)} spent`}>
      {ENTRIES.slice(0, 4).map((e) => (
        <Row key={e.what} icon={e.icon} tone={1} name={e.what} what={`${e.category} · ${e.day} · ${e.who}${e.private ? ' · private' : ''}`} value={rupees(e.amount)} />
      ))}
    </Panel>
  );
}

export function HoldingsPanel() {
  return (
    <Panel title="Holdings" aside={`4 of ${String(HOLDINGS.length + ABROAD.holdings)}`}>
      {[0, 3, 7, 9].map((i) => holdingRow(HOLDINGS[i] as SampleHolding))}
    </Panel>
  );
}

export function HomePanel() {
  return (
    <Panel title="Home" aside={lakh(HOME.value)}>
      <Figure label="Cost, with stamp duty" value={lakh(HOME.cost)} />
      <Figure label="Work done" value={lakh(HOME.work)} />
      <Figure label="Up since bought" value={`▲ ${lakh(HOME.upSinceBought)}`} up />
      <Figure label="Loan left" value={lakh(HOME.loanLeft)} />
    </Panel>
  );
}

export function PoliciesPanel() {
  return (
    <Panel title="Policies" aside="No gap">
      {POLICIES.map((p) => (
        <Row key={p.name} icon="policy" tone={3} name={p.name} what={p.what} value={p.cover >= 10_000_000 ? crore(p.cover) : `₹${String(p.cover / 100_000)}L`} note={`${rupees(p.premium)} a year`} />
      ))}
      <Figure label="Suggested life cover" value={lakh(SUGGESTED_COVER)} />
      <Figure label="Term cover in force" value={crore(COVER.termCover)} up />
    </Panel>
  );
}

export function GainsPanel() {
  return (
    <Panel title="Capital gains" aside="2026–27">
      <Figure label="Long term, net" value={`+${rupees(GAINS.longTerm)}`} up />
      <Figure label="Short term, net" value={`+${rupees(GAINS.shortTerm)}`} up />
      <Figure label="Long-term allowance" value={`${rupees(GAINS.longTerm)} of ${rupees(GAINS.allowance)}`} />
      <small>{rupees(ALLOWANCE_LEFT)} unused. It lapses on 31 March.</small>
    </Panel>
  );
}

function EventRows({ count }: { count: number }) {
  return (
    <>
      {EVENTS.slice(0, count).map((e) => (
        <Row key={e.what} icon={e.icon} tone={2} name={e.what} what={`${e.day} · ${e.note}`} value={rupees(e.amount)} note={`in ${String(e.inDays)} days`} />
      ))}
    </>
  );
}

export function CalendarPanel() {
  return (
    <Panel title="Coming up" aside="January">
      <EventRows count={4} />
    </Panel>
  );
}

export function ProjectionPanel() {
  const { steps, reachedYear } = sampleProjection();
  const shown = steps.slice(0, reachedYear === null ? steps.length : steps.findIndex((s) => s.year === reachedYear) + 1);
  const W = 260;
  const H = 116;
  // Drawing only: the figures are the projection's own, and a number is precise enough for a pixel.
  const top = Number((shown[shown.length - 1]?.target.minor ?? 1n) / 100n) * 1.1;
  const path = (pick: 'corpus' | 'target') =>
    shown
      .map((s, i) => {
        const x = 4 + (i / Math.max(1, shown.length - 1)) * (W - 10);
        const y = H - 18 - (Number(s[pick].minor / 100n) / top) * (H - 26);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join('');
  return (
    <Panel title="Projection" aside="at 6% price rise">
      <svg className="hp-chart" viewBox={`0 0 ${String(W)} ${String(H)}`} aria-hidden="true">
        <path d={`${path('corpus')}L${String(W - 6)} ${String(H - 18)}L4 ${String(H - 18)}Z`} fill="#DCEDE5" />
        <path d={path('corpus')} fill="none" stroke="#025F4C" strokeWidth="2.5" />
        <path d={path('target')} fill="none" stroke="#835A00" strokeWidth="2" strokeDasharray="5 4" />
        <text x="4" y={H - 3}>{shown[0]?.year}</text>
        <text x={W - 6} y={H - 3} textAnchor="end">{shown[shown.length - 1]?.year}</text>
        <text x="4" y="12" fill="#835A00">Target (dashed)</text>
        <text x="92" y="12" fill="#025F4C">Invested</text>
      </svg>
      <Figure label="Invested so far" value={lakh(NET_WORTH.holdings)} />
      <Figure label="Needed today" value={`₹${((FIRE.annualSpend * FIRE.multiple) / 10_000_000).toFixed(2)}Cr`} />
    </Panel>
  );
}

export const DONUT = ['#3752CC', '#066F5C', '#835A00', '#7238B6'] as const;

export function Donut({ values, label }: { values: readonly number[]; label: string }) {
  const total = values.reduce((a, b) => a + b, 0);
  const around = 289;
  let before = 0;
  return (
    <svg className="hp-donut" viewBox="0 0 120 120" aria-hidden="true">
      {values.map((value, i) => {
        const length = (value / total) * around;
        const arc = (
          <circle key={DONUT[i]} cx="60" cy="60" r="46" fill="none" stroke={DONUT[i]} strokeWidth="14" strokeDasharray={`${String(Math.max(0, length - 2.5))} ${String(around)}`} strokeDashoffset={-before} transform="rotate(-90 60 60)" />
        );
        before += length;
        return arc;
      })}
      <text x="60" y="58" textAnchor="middle" fontSize="12">Total</text>
      <text x="60" y="75" textAnchor="middle" fontSize="15" fontWeight="700">{label}</text>
    </svg>
  );
}

/** The phone in the opening: the sample household's Overview. Decorative, so hidden from a screen reader. */
export function PhoneOverview() {
  const classes = byClass();
  return (
    <div className="hp-phone" aria-hidden="true">
      <div className="hp-screen">
        <div className="hp-bar">
          Overview
          <Icon name="eye" size={18} />
        </div>
        <div className="hp-body">
          <div className="hp-scope">
            <span className="on">Household</span>
            <span>Mine</span>
          </div>
          <div className="hp-lift">
            <small>Household net worth</small>
            <b>{lakh(NET_WORTH.worth)}</b>
            <small>
              Owned {lakh(NET_WORTH.owned)} · owed {lakh(NET_WORTH.owed)}
            </small>
            <em>▲ {lakh(WORTH_CHANGE)} this month</em>
          </div>
          <div className="hp-two">
            <Panel>
              <small>India</small>
              <strong>{lakh(NET_WORTH.holdings)}</strong>
              <small>holdings</small>
            </Panel>
            <Panel>
              <small>Abroad</small>
              <strong>${ABROAD.dollars.toLocaleString('en-US')}</strong>
              <small>kept in dollars</small>
            </Panel>
          </div>
          <Panel title="Allocation">
            <div className="hp-allocation">
              <Donut values={classes.map((c) => c.total)} label={lakh(NET_WORTH.holdings)} />
              <div>
                {CLASSES.map((name, i) => (
                  <div key={name} className="hp-legend">
                    <i className={`hp-tone-${String(i)}`} />
                    {name}
                    <b>{(((classes[i]?.total ?? 0) / NET_WORTH.holdings) * 100).toFixed(0)}%</b>
                  </div>
                ))}
              </div>
            </div>
          </Panel>
          <Panel title="Coming up">
            <EventRows count={2} />
          </Panel>
        </div>
        <div className="hp-tabs">
          {['Overview', 'Money', 'Holdings', 'FIRE', 'More'].map((tab, i) => (
            <span key={tab} className={i === 0 ? 'on' : ''}>
              <i />
              {tab}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}


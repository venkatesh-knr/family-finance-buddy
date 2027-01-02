/** "When could work become a choice?" (home-page.md section 6): seven sliders, the app's own projection, nothing kept. */

import { useEffect, useRef, useState } from 'react';
import { DEFAULTS, calculate, type CalculatorInputs, type CalculatorResult } from './calculator.ts';
import { crore, lakh, rupees } from './sample.ts';

const short = (n: number) => (n >= 10_000_000 ? crore(n) : `₹${(n / 100_000).toFixed(0)}L`);

interface Slider {
  readonly key: keyof CalculatorInputs;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly show: (v: number) => string;
}

const SLIDERS: readonly Slider[] = [
  { key: 'age', label: 'Your age', min: 20, max: 60, step: 1, show: String },
  { key: 'spend', label: 'Household spending a month', min: 20_000, max: 300_000, step: 5_000, show: rupees },
  { key: 'have', label: 'Invested so far', min: 0, max: 20_000_000, step: 100_000, show: (v) => (v >= 10_000_000 ? `₹${(v / 10_000_000).toFixed(2)}Cr` : lakh(v)) },
  { key: 'monthly', label: 'Invested every month', min: 0, max: 300_000, step: 5_000, show: rupees },
  { key: 'returnPct', label: 'Growth a year', min: 4, max: 14, step: 0.5, show: (v) => `${String(v)}%` },
  { key: 'inflationPct', label: 'Price rise a year', min: 3, max: 9, step: 0.5, show: (v) => `${String(v)}%` },
  { key: 'multiple', label: 'Years of spending needed', min: 25, max: 50, step: 5, show: String },
];

const answer = (r: CalculatorResult) => (r.kind === 'never' ? 'Not within 50 years' : r.kind === 'already' ? 'Already there' : `Age ${String(r.age)}`);

const explain = (r: CalculatorResult) =>
  r.kind === 'never'
    ? 'Invest more, spend less or change an assumption.'
    : r.kind === 'already'
      ? `You would need ${short(r.targetToday)}.`
      : `You would need ${short(r.targetThen ?? 0)} by then, about ${short(r.targetToday)} at today’s prices.`;

/** The chart is drawn at the width it has, so its words stay their own size on a phone. */
function Chart({ result, age, label }: { result: CalculatorResult; age: number; label: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 500, height: 250 });
  useEffect(() => {
    const element = holder.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => {
      // The drawing takes the room the panel has; it is laid over its holder, so it never sets the size it reads.
      setSize({ width: Math.max(240, element.clientWidth), height: Math.max(250, element.clientHeight) });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, []);
  const { width, height: H } = size;
  const B = 30;
  const { points } = result;
  const last = points[points.length - 1]?.years ?? 1;
  const top = Math.max(...points.map((p) => Math.max(p.saved, p.target))) * 1.12 || 1;
  const x = (years: number) => 8 + (years / last) * (width - 16);
  const y = (value: number) => H - B - (value / top) * (H - B - 44);
  const path = (pick: 'saved' | 'target') => points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.years).toFixed(1)} ${y(p[pick]).toFixed(1)}`).join('');
  const at = result.kind === 'reached' && result.age !== null ? points[result.age - age] : undefined;
  return (
    <div ref={holder} className="hp-calc-chart">
      <svg width={width} height={H} viewBox={`0 0 ${String(width)} ${String(H)}`} role="img" aria-label={label}>
        <path d={`${path('saved')}L${x(last).toFixed(1)} ${String(H - B)}L8 ${String(H - B)}Z`} fill="#C9E35A" opacity="0.22" />
        <path d={path('saved')} fill="none" stroke="#C9E35A" strokeWidth="3.5" />
        <path d={path('target')} fill="none" stroke="#EDBA52" strokeWidth="3" strokeDasharray="7 6" />
        <path d={`M8 ${String(H - B)}H${String(width - 8)}`} stroke="#F6F2E455" />
        {at !== undefined && (
          <>
            <path d={`M${x(at.years).toFixed(1)} ${y(at.saved).toFixed(1)}V${String(H - B)}`} stroke="#F6F2E4" strokeDasharray="3 4" />
            <circle cx={x(at.years)} cy={y(at.saved)} r="7" fill="#F6F2E4" />
          </>
        )}
        <text x="8" y={H - 8}>Age {age}</text>
        <text x={width - 8} y={H - 8} textAnchor="end">Age {age + last}</text>
        <text x="8" y="16" className="is-saved">Your savings</text>
        <text x="8" y="34" className="is-target">Amount needed (dashed)</text>
      </svg>
    </div>
  );
}

export function Calculator() {
  const [inputs, setInputs] = useState<CalculatorInputs>(DEFAULTS);
  const result = calculate(inputs);
  return (
    <section className="hp-band hp-calc" id="hp-calc">
      <div className="hp-in">
        <h2>When could work become a choice?</h2>
        <p className="hp-lead">Move the sliders. It is arithmetic on your own assumptions, not a forecast or advice. Nothing you enter leaves this page.</p>
        <div className="hp-calc-grid">
          <div>
            {SLIDERS.map((s) => (
              <label key={s.key} className="hp-slider">
                <span>{s.label}</span>
                <output aria-hidden="true">{s.show(inputs[s.key])}</output>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={inputs[s.key]}
                  aria-label={s.label}
                  aria-valuetext={s.show(inputs[s.key])}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    setInputs((was) => ({ ...was, [s.key]: value }));
                  }}
                />
              </label>
            ))}
          </div>
          <div className="hp-result hp-deep">
            <span>At this pace, you could stop needing a salary at</span>
            <div aria-live="polite">
              <div className="hp-answer">{answer(result)}</div>
              <span>{explain(result)}</span>
            </div>
            <Chart
              result={result}
              age={inputs.age}
              label={`Savings and the amount needed, by age, from ${String(inputs.age)}. ${result.kind === 'reached' ? `Savings reach the amount needed, ${short(result.targetThen ?? 0)}, at age ${String(result.age)}.` : answer(result) + '.'}`}
            />
            <small>Not a forecast or advice.</small>
          </div>
        </div>
        <p className="hp-fine">The amount needed is one year’s spending times the multiple you choose, and it grows with prices every year. Savings grow once a year. Returns are not guaranteed, and tax is not included.</p>
      </div>
    </section>
  );
}

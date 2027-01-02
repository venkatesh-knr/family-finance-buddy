/**
 * "When could work become a choice?" (docs/design/home-page.md section 6). Pure: the sliders' values in, the answer out.
 * The arithmetic is the app's own (src/domain/fire.ts), which grows the savings once a year and adds the year's twelve
 * contributions at its end. Nothing here is stored or sent.
 */

import { fireLadder, fireProjection } from '../../domain/fire.ts';
import { money } from '../../lib/money.ts';

export interface CalculatorInputs {
  readonly age: number;
  /** Household spending a month, in whole rupees, as are `have` and `monthly`. */
  readonly spend: number;
  readonly have: number;
  readonly monthly: number;
  readonly returnPct: number;
  readonly inflationPct: number;
  /** Years of spending needed. */
  readonly multiple: number;
}

export const DEFAULTS: CalculatorInputs = { age: 34, spend: 70_000, have: 3_000_000, monthly: 50_000, returnPct: 10, inflationPct: 6, multiple: 25 };

export interface CalculatorPoint {
  readonly years: number;
  readonly saved: number;
  readonly target: number;
}

export interface CalculatorResult {
  readonly kind: 'already' | 'reached' | 'never';
  /** The age at which it is reached; today's when already there, null when not within the years looked at. */
  readonly age: number | null;
  readonly targetToday: number;
  /** The target in the year it is reached, grown with prices. */
  readonly targetThen: number | null;
  readonly points: readonly CalculatorPoint[];
}

const YEARS = 50;

const minor = (rupees: number) => money(BigInt(Math.round(rupees)) * 100n, 'INR');
const whole = (amount: bigint): number => Number(amount / 100n);

export function calculate(inputs: CalculatorInputs): CalculatorResult {
  const ladder = fireLadder({
    annualExpense: minor(inputs.spend * 12),
    multiplier: inputs.multiple,
    inflationPct: inputs.inflationPct,
    // Years from today: the ladder's year is how many have passed.
    fromYear: 0,
    years: YEARS,
  });
  const { steps, reachedYear } = fireProjection({
    corpus: minor(inputs.have),
    monthlyContribution: minor(inputs.monthly),
    returnPct: inputs.returnPct,
    stepUpPct: 0,
    ladder,
  });
  const points = steps.map((step) => ({ years: step.year, saved: whole(step.corpus.minor), target: whole(step.target.minor) }));
  const shown = reachedYear === null ? points : points.slice(0, Math.max(reachedYear + 3, 8) + 1);
  return {
    kind: reachedYear === null ? 'never' : reachedYear === 0 ? 'already' : 'reached',
    age: reachedYear === null ? null : inputs.age + reachedYear,
    targetToday: points[0]?.target ?? 0,
    targetThen: reachedYear === null ? null : (points[reachedYear]?.target ?? null),
    points: shown,
  };
}

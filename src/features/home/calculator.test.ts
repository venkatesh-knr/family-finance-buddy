import { describe, expect, it } from 'vitest';
import { DEFAULTS, calculate, type CalculatorInputs } from './calculator.ts';

const with_ = (change: Partial<CalculatorInputs>): CalculatorInputs => ({ ...DEFAULTS, ...change });

describe('HP-I17: the calculator, with the app’s own projection (src/domain/fire.ts)', () => {
  it('says already there when what is invested meets the target today', () => {
    // 20,000 a month is 2,40,000 a year; 25 years of it is 60,00,000.
    const result = calculate(with_({ spend: 20_000, multiple: 25, have: 6_000_000 }));
    expect(result.kind).toBe('already');
    expect(result.targetToday).toBe(6_000_000);
  });

  it('says not within 50 years when nothing is put by', () => {
    expect(calculate(with_({ have: 0, monthly: 0 })).kind).toBe('never');
  });

  it('reaches it after 25 years when there is no growth and no rise in prices: 6,00,000 a year towards 1.5 crore', () => {
    const result = calculate(with_({ age: 30, spend: 50_000, multiple: 25, have: 0, monthly: 50_000, returnPct: 0, inflationPct: 0 }));
    expect(result).toMatchObject({ kind: 'reached', age: 55, targetToday: 15_000_000, targetThen: 15_000_000 });
  });

  it('reaches it in the fifth year on growth alone: 1 crore at 10% passes 1.5 crore between the fourth and fifth', () => {
    const result = calculate(with_({ age: 40, spend: 50_000, multiple: 25, have: 10_000_000, monthly: 0, returnPct: 10, inflationPct: 0 }));
    expect(result).toMatchObject({ kind: 'reached', age: 45 });
  });

  it('grows the target with prices: 1.5 crore at 6% for five years is 2,00,73,383', () => {
    const result = calculate(with_({ age: 40, spend: 50_000, multiple: 25, have: 10_000_000, monthly: 0, returnPct: 20, inflationPct: 6 }));
    expect(result.kind).toBe('reached');
    expect(result.points[5]?.target).toBe(20_073_383);
  });

  it('draws at least eight years, and three past the year it is reached', () => {
    expect(calculate(with_({ spend: 20_000, have: 6_000_000 })).points).toHaveLength(9);
    const late = calculate(with_({ age: 30, spend: 50_000, multiple: 25, have: 0, monthly: 50_000, returnPct: 0, inflationPct: 0 }));
    expect(late.points).toHaveLength(29);
    expect(calculate(with_({ have: 0, monthly: 0 })).points).toHaveLength(51);
  });
});

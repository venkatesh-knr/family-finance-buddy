import { describe, expect, it } from 'vitest';
import { ABROAD, ALLOWANCE_LEFT, COVER, ENTRIES, SUGGESTED_COVER, EVENTS, FIRE, HOLDINGS, HOME, MONTH, NET_WORTH, byClass, lakh, rupees, sampleProjection } from './sample.ts';

describe('HP-I12: the sample family is one set of figures that agree with each other', () => {
  it('adds the holdings to each class and to the total', () => {
    expect(byClass().map((c) => c.total)).toEqual([2_140_000, 960_000, 820_000, 900_000]);
    expect(HOLDINGS.reduce((sum, h) => sum + h.value, 0)).toBe(4_820_000);
  });

  it('owns the holdings and the home, and owes the loan', () => {
    expect(NET_WORTH).toEqual({ holdings: 4_820_000, owned: 11_320_000, owed: 2_400_000, worth: 8_920_000 });
    expect(HOME.value - HOME.loanLeft).toBe(4_100_000);
  });

  it('adds December: came in, spent, invested and left in the bank', () => {
    expect(MONTH.spent).toBe(68_400);
    expect(MONTH.cameIn - MONTH.spent).toBe(116_600);
    expect(MONTH.inBank).toBe(MONTH.cameIn - MONTH.spent - MONTH.invested);
  });

  it('counts the next seven days from the same list the calendar shows', () => {
    const week = EVENTS.filter((e) => e.inDays <= 7);
    expect(week.map((e) => e.amount)).toEqual([26_400, 5_400]);
  });

  it('projects with the app’s own arithmetic: 25 years of spending, reached some years on', () => {
    expect(FIRE.annualSpend * FIRE.multiple).toBe(20_500_000);
    const projection = sampleProjection();
    expect(projection.steps[0]?.target.minor).toBe(2_050_000_000n);
    expect(projection.reachedYear).not.toBeNull();
    expect(ABROAD.dollars).toBe(4_860);
  });

  it('works the suggested cover and the unused allowance out of the same figures', () => {
    expect(SUGGESTED_COVER).toBe(9_880_000);
    expect(COVER.termCover).toBeGreaterThan(SUGGESTED_COVER);
    expect(ALLOWANCE_LEFT).toBe(41_000);
    expect(ENTRIES.filter((e) => e.private)).toHaveLength(1);
  });

  it('writes amounts the Indian way', () => {
    expect(rupees(116_600)).toBe('₹1,16,600');
    expect(lakh(4_820_000)).toBe('₹48.2L');
  });
});

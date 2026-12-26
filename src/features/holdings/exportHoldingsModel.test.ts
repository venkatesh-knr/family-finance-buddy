import { describe, expect, it } from 'vitest';
import { goldWords, incompleteReason, leftOutRows, privateSentence } from './exportHoldingsModel.ts';

describe('what the export preview says', () => {
  it('gathers what is left out under the board’s words, with a count each', () => {
    const rows = leftOutRows([
      { kind: 'deposit', reason: 'Not a market investment' },
      { kind: 'bond', reason: 'Not a market investment' },
      { kind: 'retirement', reason: 'Not a market investment' },
      { kind: 'gold', reason: 'Not a market investment' },
      { kind: 'other', reason: 'Not a market investment' },
      { kind: 'equity', reason: 'Not an Indian or US market holding' },
      { kind: 'gold', reason: 'Not an Indian or US market holding' },
    ]);
    expect(rows).toEqual([
      { label: 'Deposits, bonds', reason: 'Not a market investment', count: 2 },
      { label: 'PPF, EPF, NPS', reason: 'Not a market investment', count: 1 },
      { label: 'Physical gold', reason: 'Not a market investment', count: 1 },
      { label: 'Other', reason: 'Not a market investment', count: 1 },
      { label: 'In another currency', reason: 'Not an Indian or US market holding', count: 2 },
    ]);
  });

  it('says one private holding and several in their own words, and nothing for none', () => {
    expect(privateSentence(0)).toBeNull();
    expect(privateSentence(1)).toBe('1 of these is private. It is yours, so it goes in your file. Nobody else’s holdings do.');
    expect(privateSentence(2)).toBe('2 of these are private. They are yours, so they go in your file. Nobody else’s holdings do.');
  });

  it('says which of the mutual funds are gold', () => {
    expect(goldWords(0)).toBeNull();
    expect(goldWords(1)).toBe('One of them is gold');
    expect(goldWords(3)).toBe('3 of them are gold');
  });

  it('follows “Check:” in lower case', () => {
    expect(incompleteReason('Your purchases come to 1 units.')).toBe('your purchases come to 1 units.');
  });
});

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The broker's average price is a stated figure only: it never enters cost, gain, return, tax or the allocation return (docs/decisions.md, "Broker files", 23 November 2026). Those come from lots
 * alone. This test holds that by construction: the column is named in a short list of files, and every one of them is a place that stores it, copies it, or says it in words. Anything that
 * computes with money does not appear on the list, so a calculation that reached for the price would fail this test before it failed a person.
 *
 * To read the price somewhere new, put the file here and say why. That is the conversation the rule asks for.
 */

const ROOT = join(__dirname, '..', '..', '..');

/** Each file that may name the column, and what it does with it. */
const MAY_NAME_IT: Readonly<Record<string, string>> = {
  'supabase/migrations/20261128120000_holding_stated_average_price.sql': 'adds the column, its check, and the comment that says it is never cost',
  'supabase/tests/holding_stated_average_price.test.sql': 'proves its shape and who reads it',
  'src/repo/brokerImport.ts': 'writes it beside the stated quantity, and reads it for nothing',
  'src/repo/brokerImport.test.ts': 'tests the row the writer builds',
  'src/domain/export/entities.ts': 'lists it among the columns a backup leaves out',
  'src/repo/holdings.ts': 'selects it with the holding, for the detail to say in words',
  'src/repo/mapping.ts': 'carries it, with its currency, beside the stated balance, and nowhere else',
  'src/repo/mapping.test.ts': 'tests that it is carried so, and refused without a currency',
  'src/domain/broker/averagePrice.guard.test.ts': 'this test',
};

const SKIP = new Set(['node_modules', 'dist', '.git', 'test-results', 'screenshots', 'screenshots-before']);

function* walk(directory: string): Generator<string> {
  for (const name of readdirSync(directory)) {
    if (SKIP.has(name)) continue;
    const path = join(directory, name);
    const info = statSync(path);
    if (info.isDirectory()) yield* walk(path);
    else if (/\.(ts|tsx|sql|mjs)$/.test(name)) yield path;
  }
}

describe('the broker’s average price never counts', () => {
  it('is named only by the files that store it, copy it or say it', () => {
    const naming: string[] = [];
    for (const root of ['src', join('supabase', 'migrations'), join('supabase', 'tests'), 'scripts']) {
      for (const file of walk(join(ROOT, root))) {
        if (/stated_average_price|statedAveragePrice/.test(readFileSync(file, 'utf8'))) naming.push(relative(ROOT, file).split(sep).join('/'));
      }
    }
    const unexpected = naming.filter((file) => !(file in MAY_NAME_IT));
    expect(unexpected, `These files name the broker's average price and are not on the list in ${'averagePrice.guard.test.ts'}: a calculation must not read it.`).toEqual([]);
  });

  it('is not read by any calculation in the domain, whatever it is called there', () => {
    // The pure calculations (cost, gain, return, tax) take lots and disposals. A statement's price travels as `averagePrice` on a stated position, which only the preview words read.
    const readers: string[] = [];
    for (const file of walk(join(ROOT, 'src', 'domain'))) {
      const path = relative(ROOT, file).split(sep).join('/');
      if (path.startsWith('src/domain/broker/') || path.startsWith('src/domain/export/') || path.endsWith('.test.ts')) continue;
      if (/\baverage_?price\b|\baveragePrice\b/i.test(readFileSync(file, 'utf8'))) readers.push(path);
    }
    expect(readers).toEqual([]);
  });
});

/**
 * The holdings file (docs/design/investments.md, part A, IV-I6): the code has been checked by the form that calls this; the rows are
 * read, the file is built, the export is recorded, and only then is the file saved. If the record fails, this throws before any file
 * exists. It is made on this device and nothing is uploaded.
 */

import { buildHoldingsFile, holdingsFileName } from '../../domain/export/holdingsFile.ts';
import { saveFile } from '../../lib/workbookFile.ts';
import { readOwnHoldings, recordHoldingsExport } from '../../repo/holdingsExport.ts';

export async function runHoldingsExport(householdId: string): Promise<{ readonly filename: string }> {
  const own = await readOwnHoldings(householdId);
  const now = new Date();
  const made = buildHoldingsFile({ ...own.rows, now });
  await recordHoldingsExport(own.householdId, made.preview);
  const filename = holdingsFileName(now);
  saveFile(new TextEncoder().encode(made.text), filename, 'application/json');
  return { filename };
}

#!/usr/bin/env node
// The scheduled health check's last step (ops/backups-repo/.github/workflows/health.yml; docs/roadmap.md slices 4.7 and 4.10).
// Readings come in as environment variables, the verdict goes out as lines and an exit code; the judging is
// scripts/lib/health.mjs, which is tested. Prints problems as GitHub error annotations and as plain text for the issue.
import { appendFileSync } from 'node:fs';
import { checkHealth } from './lib/health.mjs';

const num = (v) => (v === undefined || v === '' ? null : Number(v));
const text = (v) => (v === undefined || v === '' ? null : v);

const verdict = checkHealth(
  {
    siteStatus: num(process.env.SITE_STATUS),
    siteHasApp: process.env.SITE_HAS_APP === 'true',
    lastBackupAt: text(process.env.LAST_BACKUP_AT),
    lastPriceFetchAt: text(process.env.LAST_PRICE_FETCH_AT),
    pricedByFeed: num(process.env.PRICED_BY_FEED),
  },
  new Date(),
);

if (verdict.ok) {
  console.log('  ✓ The site answers, the last backup is recent, and prices are recent or nothing is priced by a feed.');
  process.exit(0);
}
for (const p of verdict.problems) console.log(`::error::${p}`);
if (process.env.GITHUB_OUTPUT !== undefined) {
  appendFileSync(process.env.GITHUB_OUTPUT, `problems<<EOF\n${verdict.problems.map((p) => `- ${p}`).join('\n')}\nEOF\n`);
}
process.exit(1);

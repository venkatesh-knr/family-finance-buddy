#!/usr/bin/env node
// Usage: node scripts/backup-compare-counts.mjs before.txt after.txt restored.txt
// Exits 1, naming each table, when the restored copy is not what the source held (scripts/lib/backup-counts.mjs).
import { readFileSync } from 'node:fs';
import { compareCounts, parseCounts } from './lib/backup-counts.mjs';

const [beforeFile, afterFile, restoredFile] = process.argv.slice(2);
if (restoredFile === undefined) {
  console.error('Usage: backup-compare-counts.mjs before.txt after.txt restored.txt');
  process.exit(2);
}
const read = (f) => parseCounts(readFileSync(f, 'utf8'));
const before = read(beforeFile);
const { problems, moved } = compareCounts({ before, after: read(afterFile), restored: read(restoredFile) });

if (moved.length > 0) console.log(`  ! changed while the dump ran (allowed): ${moved.join(', ')}`);
if (problems.length > 0) {
  console.log('  ✗ The restored copy is not what the source held:');
  for (const p of problems) console.log(`      ${p}`);
  process.exit(1);
}
let rows = 0;
for (const n of before.values()) rows += n;
console.log(`  ✓ ${String(before.size)} tables and ${String(rows)} rows came back exactly.`);

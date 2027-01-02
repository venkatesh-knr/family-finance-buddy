#!/usr/bin/env node
// The stored backups, for the workflows in ops/backups-repo/ (rules: scripts/lib/backup-retention.mjs).
// Release tags are read from standard input, one a line.
//   node scripts/backup-releases.mjs latest          the newest backup's tag, or nothing
//   node scripts/backup-releases.mjs latest-time     the time it was taken, or nothing
//   node scripts/backup-releases.mjs prune           the tags to delete
//   node scripts/backup-releases.mjs size <new> [last]   exits 1, saying why, if the new backup is not believable
import { readFileSync } from 'node:fs';
import { judgeSize, latestBackup, planPrune, takenAt } from './lib/backup-retention.mjs';

const [command, newBytes, lastBytes] = process.argv.slice(2);
const tags = () => readFileSync(0, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l !== '');

if (command === 'latest') {
  console.log(latestBackup(tags()) ?? '');
} else if (command === 'latest-time') {
  const tag = latestBackup(tags());
  console.log(tag === null ? '' : takenAt(tag));
} else if (command === 'prune') {
  for (const tag of planPrune(tags()).remove) console.log(tag);
} else if (command === 'size') {
  const why = judgeSize(Number(newBytes), lastBytes === undefined || lastBytes === '' ? null : Number(lastBytes));
  if (why !== null) {
    console.log(`::error::${why}`);
    process.exit(1);
  }
} else {
  console.error('Usage: backup-releases.mjs latest | latest-time | prune | size <new> [last]');
  process.exit(2);
}

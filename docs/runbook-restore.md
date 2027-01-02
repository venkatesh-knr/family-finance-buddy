# Backing up and restoring famfinast

What is backed up, where it goes, how to set it up, and how to get the household's data back. These are slices 4.5
and 4.10 of `docs/roadmap.md`. The v0.4 gate says: **a restore has been rehearsed and the policy suite is green on the
restored copy.** The drill below is that rehearsal; the section "The monthly manual restore" is the half only the
owner can do.

## What exists

| Part | What it does | Where |
|---|---|---|
| `backup_reader` | A role that can read every row of `public` and change nothing. It bypasses row-level security, because a dump has to see every household. | `supabase/migrations/20261211120000_backup_reader.sql`, tested by `supabase/tests/backup_reader.test.sql` |
| Nightly backup | `pg_dump` as that role, refused if empty or under half the last good one, encrypted with `age` to the owner's public key, stored as a release in a **private repository** and read back. Kept: 7 daily, 4 weekly, 12 monthly. 02:00 India time. | `ops/backups-repo/.github/workflows/backup.yml` |
| Monthly restore drill | Restores a fresh dump into a local stack that has every migration, checks that every table came back with the rows it had, and runs the whole policy suite on the restored copy. | `ops/backups-repo/.github/workflows/restore-drill.yml`; on pull requests here, on seeded data only, `.github/workflows/restore-drill.yml` |
| The scripts | `backup-dump.sh`, `backup-restore.sh`, `backup-counts.sh`, `backup-compare-counts.mjs`, `backup-releases.mjs` (what to keep, and the size check) | `scripts/` |

Nothing that touches the live database runs in the public repository, whose logs anyone can read.

## What is, and is not, in a backup

**In:** every table in the `public` schema: all household data, the audit log, the rates, prices and tax rules, the
invitations (as hashes), and the sequences' positions. Data only: the schema is rebuilt from `supabase/migrations/`,
which is in git.

**Not in, and the owner should know it:**
- **Sign-in credentials.** Passwords and authenticator secrets live in Supabase's `auth` schema, and the role is
  deliberately not granted it: password hashes and second-factor secrets are the most sensitive rows in the project,
  and the backup is meant to be safe to keep. After a restore into a new project, **every person signs in afresh and
  enrols a new authenticator.** The accounts themselves are recreated with their original ids, below; nothing about
  who owns what changes.
- **Edge function secrets and settings** (the secret key held by `accept-invite`, the project's auth settings, the
  repository variables). Those are in the dashboard and in this repository's settings, not in the database.
- **Anything in Supabase Storage.** Nothing is kept there today.

## Setting it up (the owner, once)

The steps, with the commands, are in **[`ops/backups-repo/README.md`](../ops/backups-repo/README.md)**. Nothing in this
repository can do them. The migration that creates `backup_reader` (`20261211120000`) comes first and is applied
with `db push`.

**Keep the private key offline** (a password manager's secure note and a printed copy where the recovery codes are
kept), because **without it every backup is unreadable, and with it anyone holding a backup can read the household.**
Never put it in GitHub.

**If any of these were ever set in this public repository, delete them** (Settings > Secrets and variables > Actions):
the secrets `BACKUP_DATABASE_URL` and `BACKUP_REPO_TOKEN`, and the variables `BACKUP_REPO` and
`BACKUP_AGE_PUBLIC_KEY`. Then revoke the token, and give `backup_reader` a new password.

### Turning it off, or changing a password

`alter role backup_reader with nologin;` stops the backup at once. A new password is the same `alter role`, followed
by updating the secret in the private repository. If the connection string may have leaked, do both.

### When a backup is refused as too small

A dump under half the size of the last one is not stored, and the run fails. If the data really did shrink (a demo
household reset, say), run `backup` by hand with **accept_smaller** ticked. An empty dump is never stored.

## The daily health check

`ops/backups-repo/.github/workflows/health.yml` (slice 4.7) looks every morning, India time, at three things that
fail quietly: the site answers and is the app; the newest backup is under 26 hours old; if any holding is priced by a
feed, the newest non-manual price row was fetched under 35 days ago (prices are fetched only when someone presses
refresh on Holdings). It reads a time and a count from the database, never a figure. A failure
opens **one** issue labelled `health` in the private repository, and the next failing run comments on it; a healthy
run closes it. The issue is the alert, which reaches your email through GitHub, so make sure notifications for that
repository are on.

## Reading the monthly drill

It is green only if all of these held:
1. The dump listed table data and loaded into a schema built from the migrations in git.
2. Every table came back with exactly the rows it had (a table that changed while the dump ran is allowed a count it
   passed through, and is named in the log).
3. `supabase test db`, the same suite that gates the deploy, passed on the restored copy.
4. The newest stored backup is an age file of about the size of a fresh dump.

The log names each test file and its verdict and no more, because a failing test can print the rows it saw. To see
why one failed, restore the same backup on your own machine.

A red drill is the useful result. Open the run, read which step, and fix the cause before the next real need.

## The monthly manual restore (the owner)

The workflows cannot decrypt a stored backup, which is the point. Once a month, on your own machine, prove that a
stored copy opens:

1. Download the newest asset from the backups repository's Releases.
2. `age -d -i famfinast-backup-key.txt -o restore-test.dump famfinast-<stamp>.dump.age`
3. `pg_restore --list restore-test.dump | head`. You should see `TABLE DATA` lines.
4. Keep one copy of the encrypted file offline (an external drive, or a cloud drive you control), and delete the older
   offline ones after two months. This is the copy that survives GitHub itself being unreachable.
5. Delete `restore-test.dump`: it is plaintext.

## Recovering for real

When the live project is lost or ruined. Take it slowly; nothing here is urgent enough to be done tired.

1. **Make a new Supabase project in Mumbai.** Do not point anything at it yet.
2. **Apply the schema:** from a checkout of the version you want, `npx.cmd supabase link` to the new project and
   `npx.cmd supabase db push`. The schema is in git, so this is exact.
3. **Get a backup and decrypt it** as in "The monthly manual restore", steps 1 and 2.
4. **Recreate the sign-ins with their original ids.** The restored `user_account` rows refer to authentication
   users by id, and an auth user created in the dashboard gets a new one. In the SQL editor, for each row of the
   restored `user_account` (list them first: `select auth_user_id, email from public.user_account`), insert an auth user with the same id and email, with the same
   columns `supabase/bootstrap/first_household.sql` and the fixtures use; then set a temporary password with the
   dashboard's Authentication > Users. *This step has not been rehearsed against a real new project; the drill covers
   the data, not the credentials. Rehearse it once, with a spare project, before it is ever needed.*
5. **Restore the data** into the new project as its owner:
   ```
   RESTORE_VERBOSITY=default I_AM_RESTORING_INTO=<the new project's host> bash scripts/backup-restore.sh restore.dump "<superuser URL>"
   ```
   The script empties `public` first and refuses a host that is not local unless it is named like this, so a stray
   paste cannot empty the live project. It restores with triggers off (`session_replication_role = replica`, set in the psql session that loads the data): no audit rows are written about the restore
   itself, and none of the old ones are lost.
6. **Check:** run `scripts/backup-counts.sh` on the new project and compare it with the numbers in the last drill's log.
7. **Point the site at it:** change the `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` repository variables,
   redeploy, set the `accept-invite` function's secret on the new project, and deploy the function.
8. **Everyone signs in, enrols a new authenticator,** and checks a figure they know. Then switch the backup secrets
   to the new project and run the backup once by hand.

## Known limits

- A backup is as old as last night. Anything entered since is lost. Point-in-time recovery is a paid-plan feature
  (blueprint §15) and is not assumed here.
- The restore drill uses a local stack, not a second hosted project, so it proves the data and the schema and not the
  hosted settings.
- Retention is 30 days online and whatever the owner keeps offline. Neither is a legal archive.

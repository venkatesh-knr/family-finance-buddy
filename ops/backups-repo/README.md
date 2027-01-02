# The private backups repository

These files run in **`family-finance-buddy-backups`**, a private repository, and not here: this repository's Actions
logs are public, and a failed restore of live rows can say what is in them. The live connection string belongs there
and nowhere else.

| Workflow | When | What it does |
|---|---|---|
| `backup` | nightly, 02:00 India time | dumps, checks the size, encrypts, stores a release, prunes to 7 daily, 4 weekly, 12 monthly |
| `restore-drill` | 3rd of each month | restores the live data into a local stack, compares row counts, runs the policy suite |
| `health` | daily, 08:30 India time | site, last backup under 26 hours, last price fetch under 35 days (only if a holding has a feed); opens an issue |

The code they run is this repository's, at the one commit the variable `APP_COMMIT` names.

## Setting it up (once)

Never send anyone, and never commit, a password, the connection string or the `AGE-SECRET-KEY-` line.

1. **Password for the backup role.** Supabase dashboard > SQL editor. A new one, letters and numbers only:
   ```sql
   alter role backup_reader with password '<a long random password>';
   ```
2. **Encryption key**, on your own machine: `winget install FiloSottile.age`, open a new PowerShell window, then
   `age-keygen -o "$HOME\famfinast-backup-key.txt"`. Keep the file's contents in your password manager and on paper;
   without it no backup can be opened. The `age1...` line it prints is the public key. Either kind works, `age1...` or the post-quantum `age1pq1...` (about 2,000 characters); opening a backup of the second needs `age` 1.3 or later.
3. **Create the private repository** `family-finance-buddy-backups` on GitHub, **Private**, with a README.
4. **Copy the workflows into it.** In PowerShell:
   ```powershell
   git clone https://github.com/venkatesh-knr/family-finance-buddy-backups.git D:\Project\famfinast-backups
   ```
   ```powershell
   Copy-Item -Recurse D:\Project\CLAUDE\Finance_Buddy\ops\backups-repo\.github D:\Project\famfinast-backups\
   ```
   ```powershell
   git -C D:\Project\famfinast-backups add .github
   ```
   ```powershell
   git -C D:\Project\famfinast-backups commit -m "Backup, restore drill and health check"
   ```
   ```powershell
   git -C D:\Project\famfinast-backups push
   ```
5. **Find the connection string.** Supabase dashboard > Connect > **Session pooler** (port 5432). The user is
   `backup_reader.<project-ref>`, and the password is the one from step 1.
6. **Set three things in the private repository**, Settings > Secrets and variables > Actions:
   | Kind | Name | Value |
   |---|---|---|
   | Secret | `BACKUP_DATABASE_URL` | the connection string |
   | Variable | `BACKUP_AGE_PUBLIC_KEY` | the `age1...` public key |
   | Variable | `APP_COMMIT` | the full 40-character commit of this repository's `main` |

   For `APP_COMMIT`, in your checkout of this repository, after `git pull`:
   ```powershell
   git -C D:\Project\CLAUDE\Finance_Buddy rev-parse origin/main
   ```
7. **Run each workflow once by hand:** Actions > backup > Run workflow, then restore-drill, then health.
8. **Open the stored backup** (the monthly manual restore in `docs/runbook-restore.md`). Until you have opened one,
   do not count the household as backed up.

No token is needed: each workflow uses the private repository's own.

## Keeping it current

**After a migration is applied to the live database, set `APP_COMMIT` to the commit that holds it.** Otherwise the
restore drill builds an older schema and fails, which is the reminder. When this directory changes, copy each changed
file over its twin (`Copy-Item <here>\.github\workflows\backup.yml <there>\.github\workflows\backup.yml`), then commit and
push there. Copying the `.github` folder again would nest a second one inside the first.

GitHub gives a private repository a monthly allowance of free Actions minutes; these use a small part of it.

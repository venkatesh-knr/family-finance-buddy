# Handoff — working from the MSI or from the cloud

The work happens in **one place at a time**: the maintainer's Windows machine (the MSI), whether
at the keyboard or steered from the phone by Remote Control, or a cloud session. Never both at once,
and nothing is shared between the MSI and the cloud except what is in git. This file is what the next
session reads first, so whichever side it is, it starts from the same facts.

`docs/decisions.md` is the *why*: what was decided, by whom, and what it changed.
`CLAUDE.md` is the rules. `docs/blueprint.md`, `docs/tokens.md` and `docs/build-plan.md` are the
specification and the order of work. This file is the part that is neither: how to pick the work up,
and where it was put down.

---

## The rule: git is the only thing that moves

- **Everything that matters is committed and pushed before you stop.** An uncommitted edit, an
  unpushed commit and a branch that exists only on one machine are all invisible to the other
  side, and all of them are lost if that machine is not the one you return to.
- **Nothing is edited in both places.** If you are starting here, the other side has stopped.
  If you are not sure it has, it has not: ask the maintainer.
- **Main moves only by merged pull requests.** Work on a branch, open a PR, let CI go green, merge.
  Nobody commits to `main` from either side.
- **The memory a session builds up is not shared.** Claude Code's own memory lives on the machine
  it ran on. Anything a later session needs is in this file or in `CLAUDE.md`, not there.

### Starting a session (either side)

```bash
node scripts/handoff-check.mjs --arriving
```

It fetches, then lists any branch carrying work that `main` does not have, newest first, and tells
you if this checkout is behind. Then:

1. `git checkout main && git pull --ff-only`, unless the last session left a branch: check it out
   and `git pull --ff-only` it instead.
2. Read **"Where the last session stopped"** below, on that branch if there is one.
3. `npm ci` if `package-lock.json` changed.

### Ending a session (either side, and a Remote Control session on the MSI is one)

```bash
npm run handoff -- --leaving      # the same as: node scripts/handoff-check.mjs --leaving
```

It exits non-zero while anything exists only on this machine. It never pushes or discards: it tells
you what to push. Then:

1. Commit everything. A work-in-progress commit is fine; a stranded edit is not.
2. `git push -u origin <branch>` for **every** branch with work on it, not only the one you are on.
3. **Rewrite "Where the last session stopped"** on that branch and push it. One short paragraph:
   the branch, what is done, what is next, anything half-built or deliberately left broken. Do this
   even if nothing else is planned: the MSI can become unreachable without warning, and nobody will be
   there to push what was left.
4. If the work is complete, open the PR and merge on green. Then this section can say "nothing in
   flight".

The note travels on the branch and arrives in `main` with the PR, so a finished piece of work does
not leave a stale note behind.

---

## Working remotely

When the maintainer is away from the MSI they keep working from the Claude mobile app, in one of two
ways, in this order:

- **MSI on and online → Remote Control.** The maintainer steers a session running on the MSI from the
  phone. It is the same machine, the same files, the same checkout and the same Supabase CLI login.
  There is **no hand-over**, and every local rule in this file and in `CLAUDE.md` applies as normal,
  including ending the session with `--leaving`.
- **MSI off, asleep for good, or out of reach → a cloud session**, under the remote rules below.
- **Never both at once.** If a Remote Control session is live on the MSI, no cloud session works on the
  same thing.

### The remote rules (for a cloud session)

A cloud session runs on a fresh clone of what is on GitHub and nothing else. The MSI may hold commits,
branches and edits that are not pushed, which the cloud session cannot see.

- **Good to take on:** self-contained work on a **new branch from `main`**: documentation, tests,
  domain logic (pure functions with their fixtures), review fixes, and small UI changes.
- **Wait for the MSI:**
  - anything that needs a migration applied to the live project before it can be used (only the
    maintainer applies migrations, and only from the MSI's linked CLI);
  - anything that can only be judged on the running app: a layout, a contrast, a flow. A cloud session
    probably has no signed-in browser. Say what was not seen in the PR, and leave it for the MSI.
- **Never:** continue a branch the MSI may have unpushed changes on. Start a new branch from `main`
  instead, name it for what it does, and let the MSI merge or rebase it later.
- **Before stopping:** end with a **"Done remotely — check on the MSI"** list, in the final message and in
  the PR body, so the maintainer can look at exactly what needs eyes or a command on the MSI:

  ```
  ### Done remotely — check on the MSI
  - Branch and PR: <name>, <link>, CI <green or red>
  - Not seen on the running app: <screens, or "none">
  - Needs a migration applied before it can be used: <filenames, or "none">
  - Left for the MSI: <anything started and not finished, or "nothing">
  ```

  Then run `npm run handoff -- --leaving`, push, and rewrite "Where the last session stopped".

---

## Before stepping away

On the MSI, before leaving it where a Remote Control or cloud session might be needed:

- [ ] The **Claude desktop app is left open**. Remote Control needs it running.
- [ ] In **Settings › Claude Code**: the **three Remote Control switches are on**, and **Finance_Buddy is
      pinned with Worktree off**, so a remote session works in the real checkout and not in a copy.
- [ ] The **MSI is plugged in** and will not sleep on its own.
- [ ] **Everything is pushed**: `npm run handoff -- --leaving` exits 0, and "Where the last session
      stopped" below is current and pushed.

---

## The two environments

|  | Local (the MSI, Windows; also a Remote Control session) | Cloud (Linux) |
|---|---|---|
| **Shell** | Git Bash and PowerShell. PowerShell blocks `npm.ps1`: use `npm.cmd` and `npx.cmd`. Quoting an apostrophe inside `bash -c` breaks; write the file with an editor tool instead. | A normal Linux shell: `npm` and `npx`. |
| **Line endings** | `core.autocrlf=true`, so working files are CRLF and the repository stores LF. Git prints "LF will be replaced by CRLF" warnings; they are harmless. | LF throughout. Do not add a `.gitattributes` without asking: it would renormalise every file. |
| **Docker and the policy suite** | **Blocked** by the antivirus. `supabase test db` cannot run here, so SQL policy tests run **only in CI**. Push, open the PR, read the CI log. | May be available. If `docker info` works, `supabase start` then `npm run test:policies` runs the suite before pushing. If it does not, CI is the check, as here. |
| **A browser on the running app** | The built-in preview works, and the maintainer signs in. Port 5173 on the MSI belongs to another project: run this one on 5199 (`npx vite --port 5199 --strictPort`) and set `E2E_BASE_URL=http://localhost:5199` for Playwright. | Probably unavailable. UI changes then rest on unit tests, `tsc`, the build and the class-survival check, and say so in the PR. Do not claim a screen was checked live when it was not. |
| **Credentials** | The maintainer's GitHub login and Supabase CLI login. | Needs its own `gh auth` for pull requests. Never paste a token into a file or a commit. |

### The environment file

`.env` is ignored and is never committed. `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`
are **public by design** (they ship in the bundle) and are stored as GitHub repository variables,
so a cloud session can read them: `gh variable list`, or `gh api repos/venkatesh-knr/family-finance-buddy/actions/variables/VITE_SUPABASE_URL`.
Copy `.env.example` and fill both in. **An `sb_secret_…` key must never appear anywhere**, in either
environment, in any file, log or message.

---

## Cloud environment

What a cloud session needs, set in the cloud environment's own settings (name, variables, network
access, setup script) and never in a file in this repository.

### Variables (names only; no value is written anywhere in the repo)

| Name | What it is | Needed for |
|---|---|---|
| `VITE_SUPABASE_URL` | The project's base URL. Public by design. | Running or building the app. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | The `sb_publishable_…` key. Public by design. | Running or building the app. |
| `E2E_EMAIL` | The test account's email. | The Playwright suite. |
| `E2E_PASSWORD` | Its password. **A credential.** | The Playwright suite. |
| `E2E_TOTP_SECRET` | The base32 secret of its authenticator. **A credential.** | The Playwright suite. |
| `E2E_HOUSEHOLD` | The name of the household the suite runs in and resets. | The Playwright suite. |

Vite reads `VITE_*` from the process environment, and Playwright's config loads `.env.e2e` without
overriding what is already set, so no `.env` file needs to exist in the cloud.

The four `E2E_*` values are the **test account's** (it owns only the throwaway E2E household, which the
suite resets). They are optional: leave them out and a cloud session still runs `npm run test:unit`,
`npm run typecheck`, `npm run build` and the `check:*` scripts, and says the end-to-end suite was not run.
Never put the maintainer's own login, a Supabase `sb_secret_…` key or a GitHub token in any variable.

### Network access (Custom allowlist)

Allow exactly these hosts. The first two groups are the ones the work needs; the rest are what the setup
script itself reaches.

- **Supabase project host:** `<project-ref>.supabase.co`, where `<project-ref>` is the first label of the
  host in `VITE_SUPABASE_URL` (`gh variable get VITE_SUPABASE_URL`). REST, Auth and Realtime are all on
  this one host.
- **Playwright's Chromium downloads** (the hosts the pinned Playwright, 1.63, reads from its own source):
  `cdn.playwright.dev` and `playwright.download.prss.microsoft.com`. Re-read them if `@playwright/test`
  is upgraded: `grep -o 'https://[a-z.]*\(playwright\|prss\)[a-z./]*' node_modules/playwright-core/lib/coreBundle.js | sort -u`.
- **The npm registry:** `registry.npmjs.org`, for `npm ci`.
- **Only if `--with-deps` is used and the image lacks Chromium's system libraries:** the Ubuntu package
  mirrors (`archive.ubuntu.com`, `security.ubuntu.com`).
- **GitHub** (`github.com`, `api.github.com`) is for `git` and `gh`; the environment's own GitHub
  connection normally covers it. Add them only if `gh` fails.

### Setup script

Paste into the environment's setup script field. It installs the locked dependencies and Chromium only,
creates no files, is safe to run twice, and prints how long it took. It has not been timed here: on the
first run, read the last line it prints, and if it is over five minutes, drop `--with-deps` or move the
install into the cached environment snapshot.

```bash
#!/bin/bash
set -euo pipefail
SECONDS=0

# From the repository root. A script that runs elsewhere would install into the wrong place.
[ -f package.json ] || { echo "setup: run from the repository root"; exit 1; }

# Locked versions, no audit or funding round trips.
npm ci --no-audit --no-fund

# Chromium only: the suite runs in Chromium at both widths. Bounded so a stalled download fails the setup
# instead of eating the session.
timeout 240 npx playwright install --with-deps chromium

echo "setup took ${SECONDS}s"
```

---

## What neither environment can do

Only the maintainer, and never a session on either side:

- **Apply a migration to the live project.** `supabase db push`, from the maintainer's linked CLI.
  A session writes the migration and its tests; the maintainer applies it. Apply it **before** the
  app that reads its columns is deployed.
- **Enter a password or an authenticator code.** Sign-in is the maintainer's.
- **Change repository settings** (branch protection, Pages, variables) unasked.
- **Switch on two repository settings, under Settings, Code security.** Both are the maintainer's, because they are account settings and not files, and neither is on until they turn it on: **secret scanning with push protection** (it stops a push that contains a credential, and this repository is public), and **private vulnerability reporting** (it is what SECURITY.md tells a reporter to use, so until it is on, that file points at a button that is not there). Dependabot's weekly updates need no setting: they read .github/dependabot.yml.
- **Set up the backup** (`docs/runbook-restore.md`, "Setting it up"): give `backup_reader` its password, make the age key pair and keep the private half offline, create the private backups repository and its token, and set the two secrets and two variables the backup workflow names. A session never holds the private key, the password or the token.
- **Remove anything from the live database**, including the second demo household.

---

## Working agreements

These are the maintainer's, recorded here so a cloud session that has never spoken to them follows
the same ones. If one looks wrong, ask; do not assume the list is current.

- **Merge on green.** When asked to open a PR and watch CI, merge it once the check
  `Typecheck, tests, policy suite, build` passes, with no approving review (the maintainer is the
  only committer, and GitHub will not let them approve their own PR). Then watch the Pages deploy on
  `main`. If CI is red, stop and say so; never merge it. Stated by the maintainer on 2026-09-25.
- **`main` is protected.** The CI check above is required and force pushes and deletion are blocked.
  Administrators can bypass; a session does not.
- **One concern per commit**, and the commit message says why. End every commit with the
  `Co-Authored-By:` trailer the tool gives you, and every PR body with its "Generated with" line.
- **Numeric work is tested first**, with hand-worked answers. **A policy comes with a test that it
  denies.** Both are in `CLAUDE.md`.
- **Say what was not verified.** A policy test that could not run locally, a screen not seen in a
  browser: the PR says so, and CI is the check.
- **`docs/design/conformance.md` moves with the code**, in the same commit. `npm run check:design`
  gates the deploy. A difference between a screen and its artboard is a `proposed` Departure, never a
  `decided` one: the call is the maintainer's.
- **Show migrations and policies for review before building UI on them.**
- **`tests/e2e/theme.spec.ts` is not edited and no threshold is relaxed.** If a check looks wrong, say
  so and stop. If a value the maintainer gave fails a measurement, use the value that passes and report
  both numbers.
- **A full test run is saved to a file and read from there**, never filtered as it streams. Write it
  outside `test-results/`: Playwright empties that folder when a run starts.
- **The end-to-end suite runs in its own household** (`E2E_HOUSEHOLD`), which it resets before and after.
  Without that variable it warns and writes to whatever household the account opens in.

---

## Facts a session cannot get from the code

- **The live demo household was reset to the seed** (mid-October 2026), so the invented figures that used to
  be in it (a Motilal holding, a test purchase and sale on the SBI Bond) are gone. It holds the seed in
  `app.seed_demo_household` and whatever has been entered since.
- **The E2E household exists on live**, owned by the test account, marked demo. The suite resets it
  through `reset_demo_household` and a teardown fails the run if a test-created row is still visible in
  any household the account belongs to. `supabase/bootstrap/e2e_household.sql` created it.
- **A second demo household exists on live**, created by accident from the local-only fixture. Its
  login is banned and the fixture's password is public (it is in this repository). Filter any query
  over demo households by the owner, never by `kind = 'demo'` alone. Removing it is the
  maintainer's decision.
- **The local fixture** (`supabase/seed/`) belongs to the throwaway local stack. Never run
  `supabase db reset --linked`: it would apply the seeds to the live project.
- **Rates are never fetched.** Tax rules are dated rows added by a reviewed migration. A migration
  that changes the *structure* of the slabs must also end-date the rows it replaces;
  `supabase/tests/tax_rule_in_force.test.sql` fails if it does not.
- **The canvas** (`docs/design/vibrant-canvas.html`) governs layout and hierarchy; `tokens.md` and
  `icons.md` govern values. Its index lists the artboards, and every screen row in
  `docs/design/conformance.md` names its artboard. A dated side-by-side of the first 37 differences is
  in `docs/reviews/2026-10-15-mock-vs-build/` (open `index.html`).
- **Not yet decided by the maintainer:** what to do about the second demo household; a scheduled
  Budget-day reminder (planned, deferred); the four marked "Your call" in the mock-vs-build review (see
  below); the six older `proposed` Departures.

---

## Where the last session stopped

> Rewrite this at the end of every session, on the branch you were working on.

- **Environment:** local (the MSI, Windows). **11 December 2026, v0.4.0 "Trust before real data", in progress.** `v0.3.0` is tagged at `3239524`; the `v0.4.0` tag waits for you and, by the roadmap's own gate, for recovery codes working end to end, which are design only. **Merged on your word:** #256, #262, #264, #263 (policy assertions, fresh code at broker import, self-hosted fonts and CSP, SECURITY.md and Dependabot), then #276 (the roadmap in `docs/roadmap.md` and the 11 December decisions), #277 (nine proposed boards in the canvas, 92 artboards, with a *Proposed screens* section in `conformance.md`), #279 (backup and restore drill, slice 4.5), #280 (the states and accessibility checklist) and #282 (L1, one `Loading` with `role="status"`). **Open:** **#278** the account-recovery design with your six decisions, for approval to start a slice; **#283** the daily health check, slice 4.7 (it was #281, closed when #279's branch was deleted). **Nothing in v0.4 is switched on yet:** `backup.yml` fails nightly, on purpose, until you apply `20261211120000_backup_reader.sql` and do the setup in `docs/runbook-restore.md`; `health.yml` the same. **Not started, and why:** 4.8 (To fix list) needs a board and is next, now that #277 is in; the recovery slices wait for you to say which to start (A codes, B sign out of other devices, C owner's recovery invitation, D reset by email last); v0.5 waits for you to say so. **Learned:** Docker is blocked here, so pgTAP and the drill ran only in CI, and the drill's first runs found three real things (the project's postgres role cannot disable system triggers or set `session_replication_role` at connection start, so the restore goes through one psql session; a pgTAP test could not become `backup_reader` without a grant; two existing tests assumed an empty database). `pg_dump` runs as a role that bypasses row-level security, so its connection string is the most sensitive credential after the secret key. A pull request whose base branch is deleted on merge is closed and cannot be reopened: retarget or rebase it first. `SampleDoc/` is gitignored, so the board PNGs live only on the MSI; the canvas is the source. **Owner items:** the two findings of #256 (five tables not forced, three trigger functions open to anon: migrations); the `proposed` Departure from #262; the response times in SECURITY.md; the backup setup (migration, role password, age key kept offline, private repository and token, two secrets and two variables); the L1 e2e was a targeted desktop run, not the full suite.
  **For the maintainer:** (1) **The two repository settings only you can switch on**, under Settings, Code security: secret scanning with push protection, and private vulnerability reporting (until it is on, `SECURITY.md` points at a button that is not there). (2) **#256 found two things, both marked `todo` and both a migration**: five tables have RLS enabled but not forced (`audit_log`, `bond_rating_change`, `price`, `scheme_rate`, `tax_rule`), and three trigger functions are executable by `anon` (`app.account_cycle_guard`, `app.close_without_card_check`, `app.handle_new_auth_user`); the first is a hardening, the second is hygiene, and each goes green when its migration lands. (3) New `proposed` Departure from #262: the broker import's Confirm step now has a code field the board does not draw. (4) The response times in `SECURITY.md` (7, 14 and 30 days) are my proposal. (5) Still waiting on you from before: the advance-tax questions (`docs/design/advance-tax.md` section 9; the 15 December instalment is days away), whether "leave out" means the whole statement (a `proposed` Departure), and question 16 in `card-cycles.md`. **Learned:** the saved e2e sign-in expires about three hours in, so a full run of 780 tests must not be one run (the second half failed at 22 seconds each, which is not a result); the e2e specs that call `page.addStyleTag` fail against a build carrying the CSP, by design of the policy, and pass on the dev server; the full suite against the built page is `VITE_BASE=/ npx vite build --outDir <dir>`, `npx vite preview --outDir <dir> --port <p>`, `E2E_BASE_URL=http://localhost:<p>`. **Not seen by hand:** the broker import's new field and the built page were driven by Playwright only.
- **Environment:** local (the MSI, Windows).
- **Branch `step-6a-migration` (13 November 2026), PR open, for review: the migration for step 6a, built from `docs/design/ledger-income.md`.** `supabase/migrations/20261114120000_ledger_income.sql` (accounts, balances, credits, transfers, the Tax screen's typed income, credit rules, `household_money_totals`, `household_yearly_income`, the audit rule of LI-I22, and `reset_demo_household` re-created) and `supabase/tests/ledger_income.test.sql` (81 assertions). **CI's policy suite has run it and it passes** (the 81 assertions, 29 files and 669 tests in all, on a fresh database; Docker is blocked on this machine, so CI is the only place it runs), after one fix: the export's coverage test holds every table and column to the export list, so the five tables are in `NOT_EXPORTED` with reasons and the rule's three new columns are left out of its sheet. **Not applied to the live database**, which the maintainer does with `npx.cmd supabase db push` after the review. The owner confirmed its six decisions (`decisions.md`, *Step 6a: the migration's decisions*). Not in it, and next: the export list and the repository layer (TypeScript), the pure domain functions for Mine (the same rules as the SQL, held to the same vectors), and the first screen. LI-I4, LI-I12, LI-I13, LI-I21 and LI-I22 are proved by the pgTAP file and have no waiver; the others still do.
- **Merged and deployed (13 November 2026, #153; nothing in flight), design only: Money as a ledger, and how income is captured.** `docs/design/ledger-income.md` (prefix LI, LI-I1 to LI-I22, all waived until built), its boards `ledger-income-boards.html`, the amendments to `spending-capture.md` and `waivers.md`, the reviewer's order of authority, `decisions.md` (*Ledger and income, decided*), and the second audit exception in `CLAUDE.md` (audit rows for `credit_entry` and `income_entry` follow the row they record, LI-I22; wording only). Every question in section 10 was answered by the owner. **Next:** step 6a builds from it, starting with the migration for `credit_entry`, `income_entry` and the accounts, shown for review before any screen, with its audit triggers, row-level security, denying tests, `reset_demo_household` and the export list in the same migration. `docs/drafts/ledger-income-conformance.md` holds the proposed Departures for the owner.
- **Slice G, merged and deployed (13 November 2026, #150, with the owner's answers in #151; nothing in flight): soft panels replace the outlined boxes of slice F.** The owner chose them on 12 November (`decisions.md`, *Simple layout, soft panels*; `simple-layout.md` section 1 amended, SL-I7 reworded, SL-I9 new). Built: `--radius-panel` (16px, in `tokens.md` and `tokens.css`); `.card`, `.setgrp` and `.policy-card` are filled `--surface` with no border and no shadow, padding 14px 16px, 10px between panels; the lifted card keeps its outline, shadow and 18px padding at the new radius; nothing filled or outlined inside a panel (the notice, `Problem`, the names under a notice, the chart note, a deposit's watch lines, the raw statement text, the invite code, the authenticator secret and the Reports sample line are plain; the caveat popover, menu, sheet, QR code and the small controls are kept on purpose). Tests: SL-I9 and a panel-look check in `theme.spec.ts` (the one-lifted-surface test stays), the SL-I9 waiver removed, `check:docs`, `check:design`, 1582 unit tests. Full e2e: 424 passed, 8 skipped, 6 failed. Two were mine and are fixed: the earlier investing card (#148) draws its classes in `.alloc-row` and `retirement.spec.ts` matched both, so the spec now looks inside the Allocation card. The other four (upload mobile x2, the dark Holdings contrast load, the cleanup teardown) are the known stalled-page failures and passed alone. The design-conformance review gave five findings and all five were accepted and fixed (names under a notice run together, rating-watch lines lost their mark, the Reports sample bar, a 22px Reports gap, the raw statement scroll region). The owner sent the updated canvas (13 November 2026) and the soft panels boards are now in `docs/design/vibrant-canvas.html` (the ten Flat boards and the two Holdings tab boards under their old ids, SectionPanel, SectionPanelLight and the three options not chosen; 50 artboards). A second design-conformance review against them found four things: the one Add is now a pill, a Settings group heading sits with its panel, Holdings draws no line between a panel's title and its first row (all fixed), and every other button is still a 7px rectangle where the boards draw pills (a `proposed` Departure). The older differences between each screen and its board are the existing `proposed` and `unreviewed` Departures. **Waiting for the owner:** panel against page measures 1.15:1 in Mist and 1.11:1 in dark (no colour token changed). Whether the delta pill and the policy pill, which are filled shapes inside panels, stay as small controls. `CLAUDE.md` now says a small change gets no e2e and the full e2e runs once when the change is considerable.
- **Merged and deployed:** everything through #124 (#122 the handoff, #123 and #124 the export narrowed to what a person adds or changes; #119 the retirement boards and the unchecked-rate caveat, #120 Export everything, #121 the Mist light theme; #117 the retirement screens; #111 to #116: the bottom bar's ARIA role, property in net worth, the PPF calculation, the retirement migration, the CI retry and pin; and) #110 (#109 the property cost basis, #110 the property migration; before them #102 the Plan buttons' labels, #103 the test tiers in `CLAUDE.md`, #104 a holding is valued and earmarked when it is added, #106 the deposit spec, #107 scheme on the Add forms, #108 Expenses totals add up the whole period). Since #64: Close month for deposits (#65, #66); the
  palette, asset tiles, the vibrant-canvas UI pass and the FIRE read-out (#67–#73); the protection-and-flow
  design, the document-honesty checks (invariant IDs, reviewer authority, a pgTAP reader) and steps 2a
  earmarks and schemes and 2b protection (#74–#77); Departures carry a Status (#78); the Overview's four
  reversals (#79); the Holdings redesign (#80); the owner's answers on surrender value, the cover figure
  and step 6 (#81); the canvas rule, the Artboard column, the end-to-end suite in its own household and the
  seed that leaves a usable household (#82, #83); spec fixes (#84, #85); goals design and the departures
  mistake and its reversal (#86, #87); and the four screens rebuilt to their artboards: **Expenses
  (#88), More with the bar on the screens behind it (#89), Settings (#90), Profile (#92, #93), Tax (#94), Insurance (#96), Overview (#98), FIRE (#99), the holding screens (#100), the Holdings list (#101)**.
- **Done: step 6b, gold, replaced by physical gold and gold ETFs** (6 November 2026, merged and deployed as #135). The owner withdrew the jeweller's gold savings scheme. `docs/design/gold.md` was rewritten; `supabase/migrations/20261106120000_gold_physical_etf.sql` (applied to live by the maintainer, as shown and approved) drops `gold_scheme_terms`, re-makes `gold_form` as physical | etf | fund, adds `instrument.gold_purity`, moves ETFs and funds classed `gold` to kind `gold`, adds `gold_rate` (the household's typed rate per purity, appended and never edited) and replaces the demo seed and reset. The app: `src/domain/gold.ts` (value = grams × the latest rate on or before the day; cost from a price or a rate; GD-I3, GD-I8, GD-I12), `src/repo/gold.ts` (rates, add gold, and revaluing physical gold as a reading whenever a rate is typed or the grams change), `AddGold.tsx`, `GoldCost.tsx`, `PhysicalGold.tsx` (value, rate card with a plain link to IBJA, purchases, sale), `goldRow.ts`, and the physical-only liquid and emergency rule in `src/domain/earmark.ts` (GD-I10). `tests/e2e/gold.spec.ts`. **No gold rate is fetched from anywhere**, by the owner's decision (`docs/decisions.md`, Gold, physical gold and gold ETFs). Waivers that remain: GD-I11 (the month's invested view, slice S5) and GD-I13 (decided against).
- **Open for the maintainer, from the gold work:** (1) The listed-gold-ETF tax class is decided against (6 November 2026): no rows, GD-I13 stays waived and is theirs to retire. (2) **A gift's unknown cost**: the gains engine cannot tell nil from unknown, so a classed gift would book its sale price as a gain; for now a gift is left unclassed and cannot be added to classed gold. The proper fix (the engine refuses a lot of unknown cost) is a change to the tax engine and is theirs to ask for. (3) The demo's seeded necklace and coin have no tax class (the seed is in an applied migration): a small migration, shown first, would fix it. (4) Export everything does not carry `gold_form` or `gold_purity`. (5) The new `proposed` Departures in `docs/design/conformance.md`: the form's arrangement, no Shared owner, ETF by ISIN and not by name, "by V" on a rate, the below-price gap, a reading recorded and not only computed, the purchase buttons. (6) The earlier open items on recurring rules: whether a viewer or a contributor should read all the shared rules, where the rules should live, the four rules the design did not state (`docs/decisions.md`, Recurring rules), and the SMS wording in `CLAUDE.md` (S2, the share target and Paste, waits for it). 6a Flow, which 6d and 7a/7b need, still waits on about eight of the maintainer's decisions.
- **Merged and deployed (12 November 2026, #148; nothing in flight): step 7b's invested half, and a draft for step 3b.** Built: `src/domain/invested.ts` (tests first: purchases, sales, a deposit's principal on its start, what a deposit or bond paid out via `fixedIncomePayouts`, PPF in and out; bonus, split, gift, transfer and ESOP lots are counted apart and said) and `InvestedCard` on the Overview under Protection, following Mine | Household, with This month and Last month. The design-conformance review found seven things, all dealt with. **Decided by the owner on 13 November 2026:** a holding with a cost on it and no purchase counts at that cost on its opening date; a bond's start date is its purchase date (kept as built); a recurring deposit is kept out of the card; private purchases on the Household view are left as they are. **Drafts, not applied:** `docs/drafts/20261112120000_section_deduction_caps.sql` and `docs/drafts/tax_rule_deductions.test.sql`, the old-regime caps for 80C and 80D, checked against secondary sources only (the Income Tax Department's pages refused the request), so the owner or a partner finalises them against the Act (a CA is not required) before they move into `supabase/migrations`. For 3b the owner decided: seniors stay unmodelled (the draft has no senior 80D rows), a policy gets a "covers parents" marker, 80CCD(1B) is left out, and where the old regime is chosen the 80C figure is typed by hand. The pgTAP file has not been run (Docker is blocked).
- **Design merged: `design-commercial-launch`** (#138, 7 November 2026; design only, no app code). `docs/design/commercial-launch.md` (prefix CL, CL-I1 to CL-I10: public sign-up, billing, lapse and deletion, DPDP, support without access, running it) and its waivers; the document is named in `.claude/agents/design-conformance.md`; its seven decisions are in `docs/decisions.md` under *Open: selling the app*, **decided by nobody**; `docs/build-plan.md` has a note under stage 7 and no new step. **`CLAUDE.md` is unchanged:** its "No public sign-up" line stands until the owner decides item 1. Nothing about selling is scheduled or built.
- **Slice F, merged and deployed (8 November 2026, #146; nothing in flight), amends slice C below: the owner asked for the boxes back.** After using the flat build on a phone they sent seven screenshots and eight points (`docs/decisions.md`, *Simple layout, the boxes come back*). Built: every section is a plain card with hairlines between its rows (the `flat` mode of `Card`, `.flat-section`, `.flat-head`, `.flat-group`, `.stat-flat` and `--tile-ground` are gone; `.section-head` is the one new class); Recent expenses is one line an entry with a hairline between days; the category chips and the quiet button (Import, Sort) are `--surface-2` ovals; `.amount-unit` is the figure's own size, weight and colour on every screen; the floating Add is one line (`white-space: nowrap`, `width: max-content`). `simple-layout.md` section 1 and SL-I7 are amended and the Departure "Sections are boxes, and the small things are ovals" is `decided`, quoting the owner. Two readings of mine to check with them: "all entry in single line" was taken to mean the payee, category, member and amount on one row; "old style ovals" for Import and Largest was taken to be the chips' oval, not the older icon button. Where this note below says flat, read boxed. The earlier parked items still wait for the owner.
- **Merged and deployed: the simpler layout, slices A and B** (7 November 2026, #140, which carried slice A's commits; #139 was closed as empty). The owner chose a simpler layout (`docs/design/simple-layout.md`, prefix SL, SL-I1 to SL-I8; `tokens.md` section 5 follows it; colours and themes do not change). **Slice A (the field):** the underline field (`Field` in `src/ui/primitives.tsx`), `src/ui/Select.tsx` (a field that opens a bottom sheet), `src/ui/Stepper.tsx` (a form in steps, nothing written until the last button), Add a holding and Add a property in steps, Quick add with labels above its fields. **Slice B (whose figures, and tabs):** `src/app/scope.tsx` (Mine | Household, Mine first, one state across the Overview and Holdings, not remembered across sessions, no switch for a household of one) and `src/features/holdings/HoldingsTabs.tsx` (All first, then a tab per class held, in the URL as `#/holdings?kind=gold`; All is the total, a row per class and what is set aside, and a class tab is that class's holdings); the emergency fund and protection are the household's and ignore the switch. Tests: SL-I3, SL-I5 and SL-I6 in `tests/e2e/fields.spec.ts`; SL-I1, SL-I2, SL-I7 and SL-I8 in `tests/e2e/tabs.spec.ts` and `holdings-list.spec.ts`. In specs, `rowFor`, `rowsNamed` and `openHolding` in `tests/e2e/holdings.ts` look through every class tab, and `rowFor` keeps looking for 25 seconds because a holding just added is not on the list until it has read again. The full suite passed (406, 8 skipped) before #140 was opened. **Slice C (every other screen flat), on branch `simple-layout-c`, PR open:** Overview, Expenses, FIRE, Tax, Insurance, Property, Reports, Profile, Settings and More are flat: each has one lifted surface and everything else is on the page (`Card flat`, `.flat-section`, `.stat-flat`, `.setgrp`, `.policy-card`, `.more-card`). Needs attention is hairline rows, and its `due` kind is a filled mark with words for a screen reader. A tile in a flat list is tinted over the page (`--tile-ground`), and its border tint is now 78% (it was 76%) so every kind holds 3:1 on both grounds; `tileContrast.test.ts` measures both. Both design-conformance reviews were applied except what is the owner's, which is `proposed` in `docs/design/conformance.md`. **Not done, and recorded:** Add a policy stays one short inline form; per-field errors are wired on Add gold, the deposit and bond form, the retirement form, and (slice E, `simple-layout-e`) Add a property, Add a policy and its details, and Quick add, each from a pure checker (`propertyChecks.ts`, `policyChecks.ts`) with unit tests; the property screen's work and valuation forms still say a problem in one line; the household switcher, the role selects, Tax's year and member pills and Settings' Read amounts in are native selects, `proposed` for the owner; Property is not built to FlatProperty's structure (fact rows, a list of rows that open) and nothing in the test household holds a property to look at, so `screens.spec.ts` does not photograph it; the Overview's currency dot and gain chip, and Property's value size, are `proposed`. `simple-layout.md` section 1 says "small uppercase title" while `tokens.md` and the boards use sentence case: the document is the owner's to settle. The holding detail screens, Goals and the sign-in screen were not part of this slice. `npm run test:screens` captures Add holding steps 1 and 2 and Add a property step 1.
- **Merged and deployed since:** #133 (the first gold screens, now superseded by this branch) and #134 (recurring rules: the Settings group, the poster on open, the row mark). Not tested by anything: the Quoted panel and Fetch price on a fund, because no fund in the test household is linked to a price feed.
  CI has failed transiently on `ghcr.io` answering `toomanyrequests` while the policy-suite job pulled Supabase's
  images (four reruns in a row on 27 October). The workflow now pins the CLI (`2.122.0`, what `latest` was when it last went
  green) and tries `supabase start` up to five times with a longer wait each time; upgrading the CLI is a change made on
  purpose. A failure that is the SQL and not the registry still fails, on the last attempt, with its own message.
- **Migrations written but not yet applied to live: none.** Every file in `supabase/migrations/` is applied
  as far as this note knows: through `20261015120000_demo_seed_stated_balance.sql`, which the maintainer
  applied after #83. Two older ones are recorded here only by inference (the live FIRE screen reads their
  columns), so confirm once with `supabase migration list --linked` on the MSI:
  `20260929120000_fire_projection_inputs.sql` and `20260930120000_fire_return_defaults_to_nothing.sql`.
  The ones the maintainer confirmed applying: `20261011120000_earmarks_and_schemes.sql`,
  `20261012120000_protection.sql`, `20261013120000_premiums_end.sql`,
  `20261014120000_demo_seed_usable.sql`, `20261015120000_demo_seed_stated_balance.sql`.
- **Decisions the maintainer gave:** the mock-vs-build "Your call" items (23 October): **1** the emergency-fund
  line stays, as a card in the currency cards' style; **2** a ring per currency, each exactly the board's card;
  **7** FIRE's planning sections stay below the board's content as folded cards until Goals; **10** the Holdings
  filter is the board's one scrolling row with the earmark chips after the asset classes, past a hairline; a
  voided or archived private entry still counts as private (so the Profile
  count and its list include them, marked); the screens look like the mocks, with values from `tokens.md` and
  `icons.md`; a ULIP's (any policy's) surrender value is not liquid; the cover figure is said in years
  from two years; an owned home is not in the FIRE corpus; retirement is a kind (EPF, NPS and PPF, which
  means PPF moves out of the deposit schemes with a migration when step 6 builds it). In
  `docs/decisions.md` and `docs/build-plan.md`.
- **Open for the maintainer:** the six older `proposed` Departures (hero
  weight, allocation at large text, the Add picker, Fetch prices, refused returns amber against the grey
  ⓘ, Holdings list chrome); the other `proposed` rows in `docs/design/conformance.md`; bank statements for
  step 7 (below).
- **Queued, in this order:**
  1. The mock-vs-build review is finished: every screen has been rebuilt to its artboard, and what still differs is
     a `proposed` row in `conformance.md` for the maintainer to decide (the three figures called "Target" on FIRE,
     the brass primary button against the board's near-white one, and the states the boards do not draw). Also
     open: the build plan says "a scheme filter on Holdings" is built, and `Filter` has kind, earmark and currency
     and no scheme. Insurance follow-ups: `icons.md` section 4 and IC-R8 say the Stage 5 tiles
     are wired to nothing, and the insurance tile now is (`PROTECTION_TILE`), so those need the maintainer's
     wording; `theme.spec.ts` (the maintainer's file) does not list `insurance`, though axe finds nothing there in
     either theme; `insuranceFacts.healthByMember` is computed and no longer read, since Health is a flat list as
     the board draws it (`protection-and-flow.md` section 5 still says per member). Tax follow-ups: the
     explanatory sentences on Tax still write rule values as literals (₹12 lakh, ₹50 lakh, 4%, ₹1.25 lakh, 12.5%)
     where `tax_rule` is the source — read them from `ratesApplied` and the exemption and rate rows; and the
     Estimated tax figure reads ₹0 before anything is typed, which the maintainer may want worded as empty.
  2. Overview Departures still `proposed`: the Protection card, and Close the month drawn as an action.
  3. Follow-ups found on the way: the screens suite photographs More before its Tax line loads; `theme.spec.ts` does not cover More or
     Insurance (the maintainer's file); other screens may share the stale-read race fixed in the members
     list on Settings.
  4. **Step 6, property:** the migration `20261026120000_property.sql` is **applied to live** (the maintainer, 26 October).
     Built: the cost-basis function and the share, latest-valuation, staleness and equity functions
     (`src/domain/property.ts`), the repository layer (`src/repo/property.ts`) and the Property screen behind More
     (`src/features/property`). **Owed, in this order:** (a) done: property is in net worth, the allocation and the history at the household's share (`propertyAssets.ts`);
     (b) before any screen offers a property as personal: it joins
     `my_private_entry_count`, the Profile's private list and its activity names, and a sums function for the
     household total (`docs/decisions.md`); (c) a way for a contributor to reach the screen (they have no More); (d)
     `icons.md` section 4 and IC-R8 still say the property tile is wired to nothing, and it now is (`PROPERTY_TILE`),
     which needs the maintainer's wording; (e) whether a property that is not lived in is in the FIRE corpus, a rule of
     that calculation; (f) latent: a loan linked to two properties is taken once, at the first one's share, with nothing on the screen saying so, and a
     loan the reader cannot see makes a property look unencumbered, which matters the day a contributor reaches the screen;
     (g) the bottom bar's `role="group"` on a `nav` fails axe's `aria-allowed-role` on a phone, a shell fault found by the
     Property review (done in #112). (h) the Overview's "nothing has been valued" refusal now follows the as-at date, which takes a
     property's valuation into account; nothing end to end covers a personal view for a member who owns only a house. (i) `tokens.md`
     section 6 still calls `--c5` the crypto slot while the proposed Departure calls it coral and reserved for liabilities: one of the two
     is out of date. (j) one full-suite run (27 October) failed `property-net-worth.spec.ts` at the second valuation on both projects, for a
     cause not found; it passed before and after, and the spec no longer works out a date of its own. Watch for it. Then the retirement kind
     (PPF, EPF, NPS): the maintainer accepted all eight recommendations and applied the migration `20261027120000_retirement.sql`
     (30 October). Built: the PPF balance (`src/domain/ppf.ts`) and the NPS value (`nps.ts`), the repository layer
     (`src/repo/retirement.ts`), the Add form for each type (`AddRetirement.tsx`), the holding screen in the shape of each
     (`RetirementDetail.tsx`), the `retirement` class with the `--c9` lime hue, a retirement holding never liquid, and Close month writing
     each PPF's month-end value. **Owed:** the seeded 7.1% PPF rate is, by the maintainer (30 October), the current one, but it has not been compared with a real statement, so the PPF screen says "not yet checked against a statement" in both modes until `PPF_RATE_CHECKED` in `RetirementDetail.tsx` is set; the migration's conversion of any
     existing PPF deposit has not been exercised on real data (check each converted PPF's opening balance against its passbook);
     a feed for the NPS NAV and an EPF estimate between checks were left out on purpose; contributors reach the retirement screens as they
     reach any holding's.
     The design-conformance review of the retirement screens was applied except what is the maintainer's: no artboard exists (a `proposed`
     row), the tokens.md section 6 claim that the ramp is stepped in lightness (the shipped `--c1`..`--c9` are not, and the lime/rose values
     were measured darker than first chosen to hold 3:1), and whether Close month should skip a PPF whose typed passbook balance disagrees
     with the worked-out figure (today the screen says so and does not offer to overwrite, and Close month still writes the worked-out value).
  5. **Step 5**, second half: the template download and the upload (blueprint section 17). Export everything is built and its sheets are the template's shape (`src/domain/export`: `buildWorkbook`, and `readWorkbook` already reads them back, finding columns by header and naming sheet, row and column of any problem). Still to build: a template with the instructions sheet and dropdown validation, matching names to records, the preview before any write, commit as one `import_batch` (kind `template`) that can be reversed as a unit, and re-upload that updates by `id` and does not duplicate. The gate is: export, edit a hundred rows in Excel, upload, land in the same state. Also still to build in Reports: the year-end pack, the capital-gains statement, spending by category and foreign assets (drawn on the board, not shown until built). Reads are not recorded in the audit log anywhere yet, and the full export is the largest read the app makes. A partner's export has not been run (the e2e account is the owner).
  6. **6a Flow** waits for about eight decisions from the maintainer. **Goals** (step 9) is last of the
     computed steps; `docs/design/goals.md` is committed and its invariants are waived until then.
- **Bank and card import** waits for redacted sample statements the maintainer is collecting, outside the
  repository: HDFC (delimited), ICICI credit card (PDF), ICICI savings (XLS or PDF).
- **Tools:** `npm run test:e2e` (Playwright, needs `.env.e2e` and a saved session, both ignored) and
  `npm run test:screens` (screenshots into the ignored `screenshots/`). The design-conformance agent is in
  `.claude/agents/`; invoke it by naming the slice and the documents, never the conclusion. How often each
  runs is in `CLAUDE.md` (tests in tiers; the review for built or rebuilt screens and layout or figure changes,
  not for copy fixes).

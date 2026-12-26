# Family Finance Buddy

**Name.** The app is called **Family Finance Buddy**, in full, everywhere it appears to a
person — the header, the sign-in screen, the browser tab, the PWA manifest `name` *and*
`short_name`, the iOS home-screen title, notifications, emails, invitations, the README and
any store listing. There is no short form. Do not introduce one, and do not shorten it to
fit — if a label is tight, let the platform truncate rather than inventing a variant.

The only lowercase, hyphenated form is the technical slug, used for the repository, the npm
package and the Supabase project: `family-finance-buddy`.

Family finance app for an Indian household. Tracks expenses, investments across nine asset
classes, property, insurance, liabilities, FIRE targets, and Indian + US taxes.

**Architecture:** static SPA (Vite + React + TypeScript) deployed to GitHub Pages by
GitHub Actions, talking directly to Supabase (Postgres + Auth + RLS + Storage + scheduled
functions) in the **Mumbai** region. Tauri wraps the same bundle for desktop, Capacitor for
mobile. There is no server of our own and none planned.

**Read `docs/blueprint.md` before proposing any design change.** It is the full 20-section
specification. `docs/tokens.md` is the design system. `docs/build-plan.md` gives the staged
order of work and the gate each stage must pass — check it before starting something, so
later-phase work doesn't get pulled forward ahead of its foundation. `docs/roadmap.md` is the
agreed plan after v0.3.0 (v0.4 to v0.7, each release with its gate): read it before starting a
slice, and do not start a release the maintainer has not said to start. All four are
authoritative; if something here conflicts with them, ask rather than choosing.

**Read `docs/handoff.md` at the start of every session.** The work is done from the local machine or
from a cloud session, one at a time, and handed over through git. It says how to arrive and how to
leave (`npm run handoff -- --arriving` / `--leaving`), what differs between the two environments,
the maintainer's standing working agreements, and where the last session stopped.

**At the end of every session here, including a Remote Control one, run `npm run handoff -- --leaving`,
push every branch with work on it, and rewrite "Where the last session stopped" in `docs/handoff.md`**,
even if nothing else is planned. The MSI can become unreachable without warning, and nobody will be
here to push what was left. The next session may be a cloud one that sees only what is on GitHub.

---

## Invariants — never violate without discussing first

**Money and currency**
- Money is **integer minor units** (paise, cents) in `bigint`. Never floats. Format only at
  the display edge.
- Every amount carries a **currency**. Store native, derive base currency on read. Never
  overwrite the original figure with a converted one.
- Exchange rates are **dated rows, appended, never updated**. A transaction converts at the
  rate for its own date. Yesterday's net worth must not change because the rupee moved today.
- `currency` and `exposure_currency` are different things. An Indian feeder fund tracking a
  US index is `INR` / `USD`. A direct US holding is `USD` / `USD`.

**Data access and security**
- All queries go through **the repository layer**. No Supabase types past it, ever — that
  layer is the seam that makes a future server a weekend's work instead of a rewrite.
- Row-level security is the security boundary. **Deny by default.** A table with no policy
  returns nothing, and that is correct.
- Every migration **enables RLS explicitly** (`alter table … enable row level security`) and
  **grants privileges explicitly**, even though the project has an event trigger that enables
  RLS on new tables and does not auto-expose them. The project settings are a safety net, not
  the specification — migrations must be self-contained so they still do the right thing on a
  self-hosted instance or a different provider.
- **No policy without a test that proves it denies.** The policy suite gates the deploy.
- Policies do **access**, not business rules. Never put a calculation or a tax rule in one.
- Two keys, and only one ships. The **publishable key** (`sb_publishable_…`, formerly `anon`)
  goes in the bundle by design — it grants nothing the policies don't allow. The **secret key**
  (`sb_secret_…`, formerly `service_role`) bypasses every policy and must never appear in the
  repo, the bundle, a log, a build output, or an Actions secret used at build time. This repo
  is public. Add a CI check that greps the build output for `sb_secret`.
- Env vars: `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Both are repository
  variables, not secrets — they are in the shipped JavaScript either way.
- No bank or broker credentials are ever stored. Account identifiers keep last four digits
  only.
- **Every table holding household data gets its audit trigger in the same migration that
  creates the table** — never in a later one. `audit_log` is append-only: insertable by
  trigger, or by a named security-definer function that takes no figure and no name (counts of rows are
  not figures), updatable by nobody, deletable by nobody. The named functions are
  `app.record_recovery_event` (recovery codes) and `app.record_holdings_export` (the holdings file, not
  built yet); a further one is the maintainer's to allow. Adding one trigger to a new table
  is trivial; retrofitting audit across a schema that already has thirty of them is a day
  nobody enjoys. The log records reads as well as writes on tables carrying personal detail,
  because section 20 shows it to members — including reads by the owner. **Two exceptions,
  both decided by the maintainer.** (1) Upload (`docs/decisions.md`): `import_batch_row`, the
  ledger an upload from a template keeps so it can be reversed, has no audit trigger, because
  an audit row is readable by the household and the ledger's images include rows that are
  private to whoever made the upload. What it records is audited at the tables it names. It is
  read only by the upload's maker and written only by `app.record_template_row`. (2) Ledger and
  income (`docs/design/ledger-income.md` section 12, LI-I22; `docs/decisions.md`): `credit_entry`
  and `income_entry` keep their audit triggers and the log still records reads as well as
  writes, but an audit row for either is readable only by whoever can read the row it records,
  so a member's private income is not shown to the household through the log. Nothing else is
  exempt.
- **`detail_level` is a rendering preference, never an access control.** The data reaches the
  client either way — essential mode simply does not draw it. If figures ever need to be hidden
  from a household member, that is row-level security and a separate mechanism. See
  `docs/design/detail-level.md`.

**Calculation**
- The tax engine and every financial calculation are **pure functions**. No I/O, no queries,
  no `Date.now()` — pass the date in. This is the only way to test them and the only way to
  move them later.
- **Capital gains are derived from lots.** Never store a gain.
- Tax rules — slabs, rates, thresholds, holding periods — are **dated rows in `tax_rule`**,
  not constants in code. A Budget change is a data edit. Prior years recompute on the rules
  that applied then.
- Prices are written by a **driver** into the dated `price` table on a schedule. Clients
  never call a data vendor directly.

**Time and lifecycle**
- All period boundaries are **IST** (Asia/Kolkata), whatever the device says. Month-end is
  the last calendar day in IST; the tax year runs 1 April to 31 March. Timestamps are stored
  in UTC and converted for display.
- Members and categories are **archived, never deleted** — their history is the household's
  arithmetic. Deletes are soft everywhere. **Two exceptions, both hard deletes and both
  decided by the maintainer:** `reset_demo_household` (a demo household only, owner only) and
  `reverse_template_batch` (`docs/decisions.md`, Upload), which lets the person who made an
  upload from a template undo it as a unit. It removes only rows that upload itself created,
  listed in its own ledger, untouched since and referred to by nothing, all or none, and every
  delete is in the audit log. No client has a delete grant on any table, and neither exception
  widens that.
- Renaming a category changes the label only; transactions reference it by id.
- Transactions are freely editable until a figure has been relied upon (a frozen snapshot, a
  completed tax year, a generated report) — after that, **void and re-enter**.
- Offline conflicts: last write wins, and the losing version goes to the audit log.

---

## Conventions

- **Vertical slices, not layers.** "Expenses screen, repository through UI" — not "all the
  repository methods".
- **Tests before implementation for anything numeric.** Tax, XIRR, FX conversion, FIRE
  projection, FD and bond accrual. Fixtures with known answers first.
- One concern per commit. Plan before touching more than a few files.
- Show migrations and policies for review before building UI on top of them.
- **The design and the code move together, in whichever order they move.** A
  screen added to `docs/design/prototype.html` gets a row in
  `docs/design/conformance.md` saying when it will be built; a screen built in
  `src/` updates its row in the same commit. `npm run check:design` enforces the
  mechanical half — every designed screen accounted for, every claim of "built"
  naming a path that exists — and gates the deploy. Whether a screen actually
  *looks* like its mock is a person with both open; the check only stops the
  ledger becoming fiction. Deliberate departures go in that file's Departures
  table with the reason, so they are decisions rather than drift.
- **Before changing a screen, read its artboard** in `docs/design/vibrant-canvas.html` (the index at the
  top of the file lists them) as well as `docs/tokens.md`, `docs/design/icons.md` and the screen's own
  design document. **Values** — colour, size, radius, glyph — come from the token and icon documents, which
  win on any disagreement; the boards are drawn dark-only and their hex values do not settle light theme.
  **Layout and hierarchy** — what is on the screen, in what order, what is most prominent — come from the
  artboard. Where a build would differ from its artboard, do not decide it: add a `proposed` row to the
  Departures table in `docs/design/conformance.md` and list it in your report. Every screen's row in that
  file names its artboard in the Artboard column (`none` only where the canvas has no board).
- **Run the tests in tiers, so the cost matches the change.** On every change: typecheck and the unit tests.
  A small change gets no e2e: run only the new or changed tests. While working on a screen: only the e2e specs
  for the screen touched, run alone and never alongside the unit tests (that produces false failures), with the
  output captured to a file and the failures read from it. The full e2e suite runs once, before the pull
  request is opened, **when the change is considerable**. Small means small in reach, not in lines: a change to
  the stylesheet, the tokens, `src/ui/primitives.tsx`, the shell, or a repository or domain function that
  several screens use is considerable however short the diff. CI does not run e2e, so that one local run is the
  only e2e gate; CI is the final gate on everything else and is not repeated locally.
- **A finished vertical slice gets a design-conformance review before I see it** — meaning a screen built or
  rebuilt to its artboard, or a change to a layout, a figure a person reads or a rule in the design documents.
  Copy fixes, label changes, refactors and test-only changes do not get one. Invoke the
  `design-conformance` subagent, read what it says, and tell me which findings you agree with and
  which you reject and why — do not silently act on all of them, and do not silently discard one.
  Invoke it by naming the slice and the documents, never the conclusion. Good: "Review the
  currency control slice against blueprint §7 and tokens.md". Bad: "Check the currency control is
  correct" and "Verify the currency control follows the spec": they tell it what answer to come
  back with. It has its own context and reads the specification itself; point at the work, do not
  frame the verdict. Never tell it what you expect it to find, and never mention that you wrote the
  code under review.
- Respect OS text size to 200%; no fixed-height container holds text.
- **Never encode meaning in colour alone** — a gain carries a sign or arrow as well as a hue.
- Charts read colours from tokens, never literals, or they break in one theme.

## Layout

```
src/
  app/            routes, shell, providers
  features/       one folder per screen — components + hooks together
  domain/         pure calculation modules (tax, xirr, fx, fire, accrual)
  repo/           the ONLY place that talks to Supabase
  ui/             shared primitives built on docs/tokens.md
  lib/            formatters (money, dates), guards
supabase/
  migrations/     versioned SQL
  tests/          policy tests — these gate the deploy
  seed/           demo household fixture
docs/             blueprint.md, tokens.md
```

## Out of scope — do not build

- No bank credential storage, no screen-scraping, no SMS parsing (Play restricts it anyway).
- No global superuser account, and no developer backdoor. The owner role administers a
  household; that is the highest privilege in the system.
- No public sign-up. Accounts are created only by accepting a single-use, expiring invite.
- No third-party analytics or tag managers.

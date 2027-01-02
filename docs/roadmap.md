# famfinast — roadmap after v0.3.0 (v0.4 to v0.7)

Status: **proposed by Cowork on 11 December 2026, owner decisions recorded below.**
Source: the external review "famfinast Product Enhancement & UI/UX Blueprint v1.1" (7 December 2026,
`SampleDoc/GAP_AND_ENHANCEMENT/`), triaged against the repo at tag `v0.3.0` (`3239524`) in the Cowork doc
"famfinast — Review findings and roadmap proposal (after v0.3.0)". This file is the copy Claude Code works from.

Proposed boards for v0.4 to v0.6 are in `SampleDoc/Boards_proposed_2026-12-11/` (open
`proposed-boards-2026-12-11.html`; `boards-only-for-canvas.html` holds the same six `<section class="board">`
blocks ready to paste into `docs/design/vibrant-canvas.html`).

---

## 1. How every release is built (unchanged rules, restated)

- The invariants in `CLAUDE.md` hold for everything here: integer minor units, currency on every amount,
  dated append-only rates and rules, IST periods, pure `src/domain`, Supabase only behind `src/repo`,
  RLS deny-by-default, no delete grant, audit trigger in the creating migration, no bank or broker
  credentials, no third-party analytics, no server of our own.
- **Design first.** A screen is built only after its board is in `docs/design/vibrant-canvas.html` and its
  row is in `docs/design/conformance.md`. Differences from a board are `proposed` Departures, not choices.
- **Every new table**: RLS enabled and forced, explicit grants, no delete grant, membership policies plus the
  restrictive second-factor (`aal2`) policy, its audit trigger, `reset_demo_household`, the backup/export
  entity list, and a pgTAP test proving it denies (other household, wrong role, password-only session,
  private rows).
- **Numeric work is test-first** with known-answer fixtures. Simulators and projections never write a figure.
- One concern per PR, vertical slices, test tiers as `CLAUDE.md` says. Only the maintainer applies migrations.
  A PR body always says "Needs a migration applied: <files or none>".
- Each release ends with its gate passing, `docs/build-plan.md` updated, the User Manual and the Technical
  Documentation changes listed for Cowork, and a tag (`v0.4.0`, …).

---

## 2. Owner decisions

| Decision | Status |
| --- | --- |
| Release order: v0.4 Trust → v0.5 Daily use → v0.6 Goals and the new bar → v0.7 What if | Default, not yet confirmed |
| Navigation: Overview · Money · Wealth · Plan · More, in v0.6 | **Decided 11 Dec 2026** |
| First tab keeps the name **Overview** (not Home) | **Decided 11 Dec 2026** |
| **Insurance moves under Plan** (as protection) | **Decided 11 Dec 2026** |
| **Simple \| Detailed view** (the owner's idea) is built, per `detail-level.md` | **Accepted 11 Dec 2026**, default v0.5 |
| Backup storage: encrypted dumps in a private GitHub repo for 30 days, plus a monthly offline copy kept by the owner | Default — **confirm before slice 4.5** |
| Recovery: one-time recovery codes **and** a partner able to re-issue an invite | Default — **confirm before slice 4.6** |
| Budgets: household first, personal in the same release if the policies stay simple | Default |
| Notifications: in-app only until the phone app; email later, never with an amount | Default |
| Old and new regime side by side: v0.7, only after a CA checks the 80C and 80D caps | Default |
| Stage 7 (real data) starts only after the v0.4 gate | Default |

Declined, do not build: the document vault or any file/attachment storage; bank or broker credentials;
any cloud AI service; a single composite "financial health score"; renaming Overview to Home.

---

## 3. v0.4.0 — Trust before real data

Gate: **a database restore has been rehearsed and the pgTAP suite is green on the restored copy; recovery
codes work end to end; the schema-wide policy checks pass; a scheduled backup has succeeded and the owner has
opened a stored copy.** After this gate, stage 7 (real data) may start.

| # | Slice | Depends on | Notes |
| --- | --- | --- | --- |
| 4.1 | Schema-wide policy assertions (pgTAP) | — | Every `public` table: RLS enabled + forced, ≥ 1 policy, no DELETE grant to anon/authenticated; audit trigger on household tables except the two named exceptions; every SECURITY DEFINER function sets `search_path` and is not executable by anon. Failures listed for the owner, marked `todo`, never fixed in the same PR. |
| 4.2 | Fresh authenticator code before a broker-file import | — | `later.md` item. Same as `ImportStatement.tsx`. |
| 4.3 | Self-hosted fonts + meta Content-Security-Policy | — | `@fontsource` Latin subsets; CSP: self + the Supabase URL (https, wss) only; frame-busting guard; test asserts the directives; full e2e once. |
| 4.4 | `SECURITY.md` + `.github/dependabot.yml` | — | npm + github-actions weekly, grouped, SHA pins kept. The owner has switched on secret scanning, push protection and private vulnerability reporting (11 Dec 2026); Dependabot alerts and security updates and CodeQL default setup are being switched on by the owner. |
| 4.5 | Database backup and restore drill | owner confirms storage | A read-only `backup_reader` role (migration, applied by the maintainer). A scheduled Actions workflow (nightly, IST night) runs `pg_dump` with that role, encrypts with `age` to the owner's public key, keeps 30 days in a private repo. A monthly workflow restores the latest dump into a local Supabase stack and runs `supabase test db`. The connection secret is a workflow secret for this job only, never used at build time; the secret key is never involved. `docs/runbook-restore.md` describes a manual restore. |
| 4.6 | Account recovery | owner confirms approach; **design doc first** | Write `docs/design/recovery.md` (design-only PR) before any code: one-time recovery codes (hashed at rest, shown once at enrolment and regenerable from Profile with a fresh code, each usable once, every use audited and visible to the owner), what a code lets a person do (enrol a new authenticator; needs an edge function holding the secret key, like `accept-invite`), "Sign out of all other devices" (`signOut({ scope: 'others' })`), and a partner able to re-issue an invite. Boards come from Cowork after the doc is agreed. |
| 4.7 | Scheduled health check | 4.5 | Actions job: the site answers, the last backup is under 26 hours old, the last price fetch is under 35 days old when any holding has a feed (the owner, 2 January 2027) (read from the backup job's own log or an anon-safe status, never with the secret key). A failure opens an issue. |
| 4.8 | To fix list | board merged | Board: `OverviewDailyUse`, phone 3. One list gathering stale prices, missing renewal dates, unclosed months, import lines waiting for a decision and missing card statements; each with its consequence, one action and a one-week snooze (per viewer, stored on `user_account` or a small table with the usual checklist). Overview's Needs attention shows the first two and a count. |
| 4.9 | States and accessibility audit | — | A checklist in `docs/design/` of every screen's empty, loading, error, success and permission-denied states, and chart text alternatives; fix the gaps found as small PRs. Owner tests on a real Android and iOS phone. |
| 4.10 | Backup jobs in the private repository, size check, 7/4/12 retention | 4.5 | **Built** (`ops/backups-repo/`), ahead of the home page's PR 2 because no backup exists yet. The owner copies the workflows and sets the secrets. No migration. |
| 4.19 | Public home page, invite only | — | **Built** (the third part waits to be merged), before the security slices and the other open v0.4 items (the owner, 2 January 2027). `docs/design/home-page.md`. Three PRs: design, the page, then the sample app, calculator and pages. No migration. |

Start order: 4.1–4.4 now (no dependencies; already prompted), 4.6's design doc now, then 4.5 once storage is
confirmed, then 4.7, 4.8 (after the boards are in the canvas), 4.9 alongside.

---

## 4. v0.5.0 — Daily use

Gate: **every total on Budget, Where the money went and Overview reconciles to the sum of its ledger rows; no
transfer between the household's own accounts is counted as spending; no investment is counted as spending;
Simple and Detailed show identical figures where both show one (DL-I1).**

| # | Slice | Board | Notes |
| --- | --- | --- | --- |
| 5.1 | Simple \| Detailed view | `SimpleDetailed` | Build `detail-level.md` as written: `user_account.detail_level` (`essential` shown as **Simple**, `full` as **Detailed**), default Simple, per person, never on `member` (DL-I6, already asserted). Settings › Display plus a Simple \| Detailed control at the top of the Holdings list that flips the same setting (amend `detail-level.md` §7: a shortcut to the one setting, not a per-screen override). Sections hide, screens never (DL-I3); caveats always show (DL-I4); never a permission (DL-I5); capture paths never read it (DL-I2). The six DL tests. Holdings first; Overview, Money, Plan, Tax get their Detailed sections as each is changed in this roadmap. |
| 5.2 | Budget vs actual with pace | `BudgetCashFlow`, phone 1 | Existing `budget` table and `domain/budget.ts` pace. Money gains Month · Budget · Accounts (Accounts moves here from More now or in 6.1 — pick the one that keeps the bar change in one release). Household budgets first; personal if policies stay simple. Every amount opens its entries. |
| 5.3 | Where the money went (month and year) | `BudgetCashFlow`, phone 2 | Splits exactly as the close splits (spent, invested, paid to loans, kept); a month without a close is a gap. |
| 5.4 | Overview: owned and owed, the year, this month | `OverviewDailyUse`, phone 1 | Net worth card shows owned, owed and the month's change (never called a return unless attributable). 12-month chart with assets and debt and a contributed line (stage 4 outstanding item), gaps where there is no reading. "This month" tiles. Two quick actions only: + Spending, + Money in. |
| 5.5 | Reminders (in-app) | `OverviewDailyUse` phone 2, `CalendarSummaryReminders` phone 2 | Bell with a count of overdue and due-today; a list derived from the Calendar; one lead-time setting and kinds. No email or push. |
| 5.6 | Calendar: the next seven days | `CalendarSummaryReminders`, phone 1 | To pay, expected, overdue, net expected in rupees only; dollar items apart (CAL rules). |
| 5.7 | Recurring expenses and subscriptions | `SettingsRecurring` (existing) + a variant | Extend recurring rules from credits to expenses; a subscription is a recurring expense with a yearly cost line; expected items never post without a confirmation (SC-I10). Never inferred from a payee without a tap. |
| 5.8 | Money search, filters, duplicate an entry | `MoneySearch` | Readable entries only; count and total of what is shown. |
| 5.9 | Value source and age everywhere | — | Every valuation shows its source (price driver, typed, statement) and its date; stale values carry the Check mark in both views. |

---

## 5. v0.6.0 — Goals and the new bar

Gate: **no asset is counted twice (a goal earmarks part of a holding, never copies it); a private row never
reaches an aggregate, chart, tooltip or export; every old link redirects.**

| # | Slice | Board | Notes |
| --- | --- | --- | --- |
| 6.1 | The new bar: Overview · Money · Wealth · Plan · More | `NavProposed` | Wealth = Holdings · Property · Debt (loans and their payments move from FIRE). Plan = independence as the first goal, Goals, What if, Protection (Insurance). More = Calendar, Tax, Reports, Profile, Settings, with a one-time "some places moved" notice. Redirects: `/holdings`→`/wealth`, `/property`→`/wealth/property`, `/fire`→`/plan/independence`, `/insurance`→`/plan/insurance`, `/accounts`→`/money/accounts`. `access.ts` keeps contributor and viewer as today (Summary; household figures withheld). Amend `goals.md` ("FIRE becomes Goals" becomes "FIRE becomes Plan, with Goals inside it"). Wealth keeps the ledger glyph; Plan takes the flag. |
| 6.2 | Goals | Goals boards (existing) | As `docs/design/goals.md`: goals **replace** earmarks (data migration of existing earmarks, reviewed by the owner), kinds independence, emergency, education, house, other; target in today's money, inflation, expected return, monthly need. |
| 6.3 | Goal planner (education and others) | needs a board | `later.md` §3 "Goal planner": monthly amount with a yearly step-up, assumptions on screen. |
| 6.4 | Insurance: health cover overview | needs a board | Health cover per person beside the existing life-cover gap; gaps against the household's own target, never a recommendation. |
| 6.5 | Financial health indicators | needs a board | Emergency months, savings rate, debt to income, cover vs own target: separate indicators, each with formula, period, coverage and a way to fix inputs. No composite score. |
| 6.6 | Member contribution view | needs a board | Income, shared spending and investing by member, only through definer totals so private rows never show. |

---

## 6. v0.7.0 — What if

Gate: **every simulator is a pure function, test-first, with its assumptions visible and editable on screen;
nothing it shows is saved as a figure or changes a record; words describe, never advise.**

| # | Slice | Notes |
| --- | --- | --- |
| 7.1 | What if area under Plan, and the simulators of `later.md` §3 | Prepay the loan or invest; Can we afford it (covers the review's property-purchase planner: price, down payment, user-entered stamp duty and registration, loan, EMI, effect on the emergency fund and independence); FIRE with ranges (full controls: retirement age, contribution, inflation, return); Loss of income; Sell now or later. Boards from Cowork first. |
| 7.2 | Target allocation, drift and concentration | Blueprint §05's five profiles or the household's own target; drift in percentage points; a concentration alert at a threshold the household sets. Descriptive, never buy or sell. |
| 7.3 | XIRR where the ledger is complete | Only for a holding whose purchases are complete; otherwise the reason it is not shown. |
| 7.4 | Old and new regime side by side | Only after a CA checks the 80C and 80D caps; shows included and excluded schedules and the rules' checked date; never a verdict. |

---

**Investments track (beside the releases; the owner, 26 December 2026).** Three changes from `docs/design/investments.md`, one PR each:
A, a member's own holdings as one file; C, US ETFs from INDmoney; B, ICICI Direct shares, on hold until the owner's file arrives.
A and C are built after recovery slice B and before slices C and D. Nothing in v0.4 to v0.7 is removed or moved to another release.

---

## 7. Later (not scheduled)

- Stage 6: Capacitor and Tauri shells, push reminders (no amounts), biometric unlock.
- On-device AI only, per `later.md` §2: the insights feed first (no model), then "ask your money" where the device runs a model; the app computes every figure.
- Family emergency checklist: metadata only (contacts, a "nominees reviewed" yes/no, reference labels); never files, passwords, PINs, OTPs, secrets or nominee details.
- Advanced reports; the subscription launch in `docs/design/commercial-launch.md` after stage 7; DPDP obligations before any household outside the family.

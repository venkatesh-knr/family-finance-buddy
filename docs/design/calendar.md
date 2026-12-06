# Calendar: what falls due, and when

<!-- invariant-prefix: CAL -->

*Written 29 November 2026 for `docs/build-plan.md` step 8, and **decided by the owner the same day: every question in section 9 is answered there**, and it is built in the slices of section 10. The blueprint's line is* **Calendar** `/calendar`: *every dated field on one timeline, with push reminders on the lead time you set per type* (`docs/blueprint.md`, the Calendar screen, and problem 12, "Nothing has a due date").

## 1. What it is, and what it is not

A **view**. It has no table, no migration and no write. Every event on it is worked out from a record that already exists, on the day it is read, so a renewal moved on a policy moves on the calendar and nothing can disagree with its source. This is the whole reason it sits late in the build plan: there is little to show until the things that carry dates exist.

It is **not** a reminder system. Push reminders need the devices (build-plan step 6) and a notification channel the app does not have. Until then the calendar is what the Overview's *Needs attention* already is for the next thirty days (a policy renewal, a bond or deposit maturity), widened to everything dated and to a longer horizon, and read on purpose instead of surfaced.

It is **not** a to-do list. An event has no *done* state of its own. It is over when its source moves on: a policy's renewal date changes when the policy is renewed, a recurring rule's next due moves when it posts, a deposit stops maturing when it has matured. Section 7 says what an overdue event is until then.

## 2. The events, by where each date comes from

| Event | The date is | Built today | Lead time today |
|---|---|---|---|
| A deposit or bond **matures** | `fixedIncomeView` → its maturity date (`src/domain/fixed-income.ts`) | yes | `MATURITY_NOTICE_DAYS`, 30 |
| A bond **pays a coupon** | the same view's payouts (`fixedIncomePayouts`, `src/domain/invested.ts`) | yes | none |
| A policy's **renewal** | `renewalsDue` → the policy's renewal date (`src/domain/protection.ts`) | yes | `RENEWAL_NOTICE_DAYS`, 30 |
| A policy's **premium** | the next premium by its cadence from its start, to its last premium date or its lapse (`premiumsPerYear`, `cumulativePremiums`) | derivable | none |
| A **recurring expense** (rent, a subscription, an EMI typed as a rule) | `RecurringRule.nextDue` | yes | the rule's own `reminderDays` |
| **Money expected** (a salary, rent received) | `IncomeRule.nextDue` | yes | the rule's own `reminderDays` |
| A **card's payment due** | the due a card statement states (`card_payment_due`, slice 4) | yes, from the latest statement | a week after its date, then dropped (the maintainer, 4 December 2026) |
| A **loan's instalment** | `liability.due_day`, optional (slice 5, built) | a monthly loan with a day, from today on | none: a past instalment is not shown, since nothing records one as paid |
| An **advance-tax instalment** | 15 June, 15 September, 15 December, 15 March, as rules | no (the tax engine's *Still ahead*) | none |
| A **scheme's maturity** (PPF's fifteenth year, an NSC's term) | the scheme's start and its term | PPF has an opening date; the others do not | none |
| An **RSU vest** | the vesting schedule | no (the Global screen is not built) | none |

The first version reads the rows marked *yes*. Each later row joins the calendar when the step that records its date lands, and the calendar changes by one more input and nothing else (section 5).

## 3. The rule that makes it safe

**CAL-I1 — Every event is derived from a record and none is stored.** There is no event table. A test shows that the calendar of a set of records, read twice with one record changed in between, differs by exactly the events of that record.

**CAL-I2 — Dates are calendar days in IST, and the function is given today.** It reads no clock. A renewal on 31 March is on 31 March whatever the device says, and "overdue" is worked out against the day it is given.

**CAL-I3 — A date that is missing is not guessed.** A policy with no renewal date, a loan with no due day, a bond with terms the engine refuses: none has an event. They are not listed as undated either: a list of things with no date is a different screen.

**CAL-I4 — An event is the viewer's to see only if its source is.** The calendar reads through the repository, so what the household's policies and the viewer's role let them read is what it can show: a member's personal policy or rule is not on another member's calendar. A test shows it for a personal rule and a personal holding.

**CAL-I5 — An amount keeps its currency and is never added across currencies.** A day's total is per currency, and a day with a rupee and a dollar amount shows both. The amount is the source's own figure, never one worked out for the calendar.

**CAL-I6 — Closed, lapsed, archived and ended sources have no events.** A lapsed policy, a closed loan, a paused rule, an archived holding and a deposit that has matured and been paid out are not on it.

## 4. The function

A pure function in `src/domain/calendar.ts`, tests first:

```
calendarEvents({ today, from, to, sources }) → Event[]
```

`sources` is one input per kind in section 2, each already read through the repository and already narrowed to what the viewer may see. `from` and `to` are IST days. It returns events sorted by day, then by kind, then by name, each with its **day**, its **kind**, a **title** (the source's own name), an optional **amount** (a `Money`, in its own currency), whether it is **overdue** against `today`, how many **days away** it is, and a **reference** to its source (`{kind, id}`) so the screen can open it. Nothing else: no sentence is built here.

A recurring source (a rule, a premium, a coupon) is expanded across the window by its cadence from its next date, and stops at its end. A window may contain several occurrences of one rule; each is an event.

## 5. How a new input joins

One new source in `sources`, one new `kind`, and one test of its dates against its own domain function. The advance-tax instalments, when the tax engine has them, are rows in `tax_rule` (the dates of a statutory instalment change with the Budget, as a rate does: dated rows, never constants). The calendar never carries a date of its own.

## 6. The screen

The screen is not designed yet; the boards are to be drawn (section 10). What this document commits to, so that they are drawn to something:

- **An agenda, not a month grid, first.** A phone is the main device (the owner, passim), and a month grid of dots says *something is due* and not *what*. The agenda is the days that have events, soonest first, each day a soft panel of its events, under a heading for the stretch it is in: **Overdue**, **This week**, **Later this month**, then each month.
- **A row** says what it is (the title), the kind in words and a mark (never colour alone), the amount if there is one, and how far away it is (*in 4 days*, *today*, *3 days ago*). Pressing it opens its source.
- **A horizon** of the rest of this month and the next two, with *Show more* for the next three. Not a calendar the person pages through: an agenda that is short because it is dated.
- **A filter by kind**, and a **member** filter where the household has more than one, following the Mine / Household scope the Overview and Holdings share (`src/app/scope.tsx`).
- **Empty**: *Nothing is due in the next three months.* and, where a household has no dated records at all, a line saying which records make events (a policy with a renewal date, a deposit, a recurring rule).
- Where it lives: section 9, question 1.

## 7. Overdue

An event whose day has passed and whose source has not moved on is **overdue**: a premium not marked paid, a rule that has not posted, a renewal date that has not been advanced. It stays under **Overdue** until the source moves (a card's payment due is the one exception, section 9, slice 4: a week, then dropped), because a renewal that quietly drops off a list when its date passes is the failure the calendar exists to prevent (blueprint problem 12). It says how long ago (*3 days ago*), and carries the *Check:* mark (`docs/design/icons.md` section 8): it is not an error, it is something to act on.

## 8. What this does not do

No push reminders; no email; no calendar file for another app (an `.ics` subscription is a feature of its own, and a URL that carries a household's dates is a privacy decision); no editing of a date here; no "mark as done"; no cash-flow forecast (the blueprint's third line under the calendar, *Cash-flow forecast*, is a different function over the same events and gets its own design); no past beyond what is overdue.

## 9. Questions for the owner

1. **Where does it live?** The bar has five places and a thumb cannot aim at more (`docs/design/conformance.md`, *Primary navigation*). Options: (a) behind **More**, with the Overview's *Needs attention* linking to it; (b) a **Coming up** section on the Overview, with a link to the whole agenda; (c) both. The blueprint says `/calendar`, which is a screen of its own. Recommended: (c), a short *Coming up* on the Overview and the whole agenda behind More.
2. **How far ahead?** The rest of this month and two more, with a way to see three more (section 6), or a different default.
3. **SIPs.** The blueprint names *SIP debits*. Is a SIP a **recurring rule** with an investment category (so it is already an event), or does a SIP deserve a record of its own with the fund it buys? Recommended: a recurring rule, until a SIP needs a fund.
4. **A loan's instalment date.** A liability has an instalment and a cadence and no day. Add a due day (a column, a migration, a field in the loan's form) so a loan has events? Recommended: yes, optional, in its own slice.
5. **A card's payment due.** The statement a card import reads states a due date. Show it as an event? It is the most expensive date to miss. Recommended: yes, from the latest statement's due.
6. **Advance tax.** Show the four statutory instalments from a household's tax step on, for a household that has any tax to pay in advance, or never? Recommended: when the tax engine says an advance instalment is due for the year, and not before.
7. **Scheme maturities.** PPF has an opening date and a fifteen-year term; the other schemes have no date. Show PPF's now, and the rest as they gain a date?
8. **Premiums as well as renewals.** A policy has both: the renewal (the date the policy renews) and the premium (what is paid, on a cadence). Are they two events or one? Recommended: one event, the premium, saying *renews* where it is the renewal.
9. **Lead times.** Rules carry their own `reminderDays`; maturities and renewals are fixed at 30. Until push exists, the lead time changes only how early an event is *called out* on the Overview. Leave as is, or give every kind a setting now?
10. **Amount on a day.** A day with several amounts: show each, and a total per currency, or each only? The calendar never adds across currencies (CAL-I5).

### The owner's answers (29 November 2026)

1. **Where it lives.** **(c), both.** The whole agenda is behind More at `/calendar`, and the Overview has a short *Coming up* section with the next five events, overdue first, and *See all*.
2. **Horizon.** The rest of this month and the next two, with *Show more* for the next three.
3. **SIPs.** A **recurring rule with an investment category**. No SIP record of its own.
4. **A loan’s instalment day.** Yes, an optional due day, **in its own later slice**, not now.
5. **A card’s payment due.** Yes, from the latest statement’s due, **in its own later slice**.
6. **Advance tax.** Only when the tax engine says an instalment is due; a later slice.
7. **Scheme maturities.** PPF now, if its opening date and term give one; the others as they gain a date, in a later slice.
8. **Premium and renewal.** **One event, the premium**, saying *Renews* where it is the renewal.
9. **Lead times.** Left as they are until push reminders exist.
10. **Amounts on a day.** Each is shown **on its own row, with no day total**. Never added across currencies (CAL-I5).

Consequences for the sections above: the first version's inputs are the rows of section 2 marked *yes*, with a policy’s premium and renewal as one event (question 8); a card’s due, a loan’s due day, advance tax and the other schemes are later slices, each when its date is recorded (questions 4 to 7); the Overview’s *Coming up* is part of the screen slice (question 1); a day’s amounts have no total (question 10), which replaces the wording of section 6 and of question 10 above where they offered one.

### Slice 4, a card's payment due (4 December 2026)

Built as two parts, because the first needs a migration that only the maintainer applies (`supabase db push`; merging does not).

**4a, for review, not applied** (`20261204120000_card_payment_due.sql`, `supabase/tests/card_payment_due.test.sql`, `src/domain/statement/cardDue.ts`). The statement's payment due date is read by the importer (`paymentDueDate`) and was never kept. It is not a column on `account_balance` as the first reading of question 5 suggested: a balance is recorded only for a statement dated on a month end (or, for a statement-date card, on its date), so a month-end card's mid-month statement, which is the usual card, records no balance and has no row to carry a date. The table is `card_payment_due`, one row per card and statement date: the statement's date, the due date, the sum due and the batch. Read as the account it names is, written by an owner, a partner and a contributor, never deleted, audited, cleared by the demo reset. `cardPaymentDue(statement)` gives it from a parsed statement, and gives nothing (CAL-I3) where the statement prints no due date, a due date before its own date or more than sixty days after it, a problem, or a card in credit.

**4b, built (4 December 2026, the migration having been applied):** `src/repo/cardDues.ts` reads the dues; `calendarEvents` takes a *card* source (`CardDueSource`: the card, its latest statement's date, its due date and sum; a later statement supersedes an earlier, each card by its own) and gives a *Payment due* event on the due day with the statement's sum in the card's own currency; `calendarSources` names the card with its last four (said once) and drops a due whose card the viewer cannot read (CAL-I4) or that is archived (CAL-I6); `useCalendar` reads the cards and the dues together and says *card payments* by name when either could not be read. The row opens Accounts. The statement import records the due with the statement (`commitImport`'s `paymentDue`, one per card and statement date, replacing itself when the statement is read again), says it in the preview (*Payment due 5 Dec: ₹28,640.00. It will be on the Calendar.*), and imports a statement with nothing else new when its due is not yet recorded, so a statement read before there was a place for the date can be read again to give it. A card's due follows the card, so it is readable by an owner and a partner for the household's cards, by a contributor for their own and by a viewer for none; the Calendar is the owner's and partner's (a contributor has none), so what the import tells a contributor is that the date is kept for the household's Calendar. The preview says the Calendar will show a due only when it will (`cardDueShown`: the card's latest statement, and no more than a week past its date), and offers a statement for its due alone only then, for a rupee card that is there or is being added (the rule the writer uses); where the dues already recorded could not be read it says only that the date is kept.

**Decided by the maintainer, 4 December 2026:** a card's due that has passed says *Check:* and how long ago for **seven days, and is then no longer shown**. A statement is the only thing that says the bill was paid, so staying overdue until the next statement would call out a bill that was paid on time for a month. The other overdue rules (section 7) are unchanged.

**Proposed, not decided: a done mark.** The maintainer asked (4 December 2026) whether an event can be marked done. It cannot, by design (section 1: an event has no state of its own and ends when its source moves on). A done mark would be a stored fact about one occurrence of a rule or a due (its source and its date), which is the one thing CAL-I1 says is not stored, and it needs a table of its own, its policies and its test. It would also let a paid card bill stop calling for a check: until then a card paid in full and on time says *Check:* for its week, in Coming up as well, every month. Not built; the owner decides whether the calendar becomes something a person ticks, and for which kinds.

## 10. The order of the work

1. **This document**, with the owner's answers.
2. **The boards** (`Calendar`, `CalendarEmpty`, and a *Coming up* on the Overview if question 1 is (b) or (c)), drawn in `docs/design/vibrant-canvas.html` from a Cowork prompt, in both themes and at 375 and the 1280 desktop.
3. **The domain**, tests first: `calendarEvents` over the inputs marked *yes*, with the six invariants asserted.
4. **The screen**, from the boards: the agenda, the filters, the empty state, and the Overview's *Coming up* if chosen.
5. **Each later input**, one slice each as its step lands: a card's due, a loan's due day, advance tax, scheme maturities.

### Slice 5, a loan's due day (4 December 2026)

**5a, for review (migration not applied):** `20261205120000_liability_due_day.sql` adds `liability.due_day` (smallint, 1 to 31, optional) with `supabase/tests/liability_due_day.test.sql` (the shape; and that the column follows the loan's own policies: an owner sets it, a viewer and another household's owner cannot). No new table, policy or grant. `calendarEvents` takes a *loan* source (`LoanSource`), tests first: a *Payment due* event on its day of each month from today on, in a short month on the last day (a 31 is 30 November, 28 February and 29 in a leap year), the instalment in the loan's own currency (none where the loan has none, and it is still an event), and nothing for a loan with no day or a day outside 1 to 31 (CAL-I3), a closed loan (CAL-I6) or another member's personal loan (CAL-I4). **A loan has events only if it is monthly:** a quarterly, half-yearly or yearly loan would also need the month its day falls in, which is not recorded and is not guessed (CAL-I3). A loan has no record of an instalment being paid, so a day that has passed is not overdue and a past one is not shown. The row opens the Plan, at its loans. `calendarSources` passes no loans yet. **5b, built (4 December 2026, the migration having been applied):** the Plan's read returns the day (`Liability.dueDay`), `addLiability` writes it and `setLiabilityDueDay` changes it (an owner or a partner; the column refuses a day outside 1 to 31, and the form says so first, in a sentence). On the loans card of the FIRE screen each loan's row says what the Calendar does with its day (`loanDueDay.ts`, tested) and offers *Set the day* or *Change the day*; the add-a-loan form asks *Day of the month* when *Every* is monthly. `useCalendar` reads the loans with the Plan (a Plan that could not be read says *policies* and *loans* by name), `calendarSources` leaves out a card's EMI debt (its date is the statement's due), and the row opens the Plan with the *Loans and policies* card open and in view (`#/fire?section=loans`). A closed loan's row says its day is kept and that a closed loan is not on the Calendar, and a loan that is not monthly says that only a monthly loan is (and is not offered a day to set, as the add form does not ask one). The Overview's *Coming up* counts card dues and loans among the dated records it draws for (it had left the dues out). Its departures are `proposed` in conformance.md.

**Questions for the owner, parked (all `proposed`):** whether a non-monthly loan should get a month beside its day (so its instalments have events), whether a loan whose instalment this month is already paid should be left off (it needs a link from a payment to its instalment, which does not exist), and whether `due_day` should travel in a backup (it is left out of the Liabilities sheet for now).

### Slice 6, scheme maturities and advance tax (5 December 2026)

**Decided by the owner, 5 December 2026** (`docs/decisions.md`): the opening date of a PPF account is an **input**, and its maturity is worked out from it. Advance tax gets an **input for what has been paid**, with the instalments worked out from it. A done mark stays unbuilt, and loans stay as built (section 9, slice 5).

**6a, PPF, for review (migration not applied).** `20261205130000_ppf_opened_on.sql` with `supabase/tests/ppf_opened_on.test.sql` (run only in CI); `ppfMaturity` in `src/domain/ppf.ts` and a *scheme* source in `calendarEvents` (`SchemeSource`: the holding, its maturity or none), tests first. `ppf_account` has `opening_date`, which is the date its opening *balance* is as at (a 31 March credit is as good as the day the account opened), so it is not the account's opening day. A new optional `ppf_account.opened_on` is the day the account was opened. The maturity is **31 March of the fifteenth financial year after the one it opened in**: an account opened on 10 August 2015 is in 2015-16, which ends 31 March 2016, and matures 31 March 2031. A PPF with no `opened_on` has no event (CAL-I3). Extensions in blocks of five years are not modelled, so after maturity the account has no further event. The maturity event has no amount: the balance on that day would need rates not yet notified (CAL-I3), and the Calendar does not guess one.

**6b, PPF, the screens (built, the migration applied 5 December 2026):** the repository reads and writes `opened_on` (`listPpfAccounts` reads the accounts alone, for the Calendar); the PPF form asks for it (*Opened on*, optional, in the add form's third step and in the account's own correction form), and `openedOnProblem` in `src/domain/ppf.ts` refuses a day after today or after the day the balance is as at, with a sentence, as the database does with a check; once a day is given the form says the day it matures; and `useCalendar` reads the PPF accounts with the holdings, so a PPF with an opening day has one *Matures* row, with no amount, wearing the retirement tile its holding wears (`icons.md` section 9: the tile of the record it came from) and opening the holding, and a PPF that could not be read is named in the line that says what could not be (`PPF accounts`). Unit tests: `ppf.test.ts`, `calendarSources.test.ts`, `mapping.test.ts`; end to end: `retirement.spec.ts`. **6c, advance tax:** designed in `docs/design/advance-tax.md` (6 December 2026: the payment a member records, where the rules live, the function, the screens, and nine questions for the owner); not built, and waiting for the answers.

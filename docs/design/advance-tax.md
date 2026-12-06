# Advance tax: what has been paid, and what is due next

<!-- invariant-prefix: AT -->

*Written 6 December 2026, for the owner's answers, as slice 6c of `docs/design/calendar.md` section 10. The owner decided on 5 December 2026 (`docs/decisions.md`, Calendar) that the household enters **the advance tax it has paid** and the instalments due are **worked out from that**; "where it is recorded and whose it is" were left as this document's questions. Nothing here is built, no migration is written, and every question in section 9 has a recommendation and waits for an answer.*

*The next instalment falls on **15 December 2026**. This document is written so that the answers can be given quickly; the slices of section 8 are ordered so that the first one a person can use (the payment, typed, and the Tax screen's line) does not wait for the rest.*

## 1. What it is, and what it is not

A member who expects to owe tax above a small threshold after what has been taken off at source pays it in **four instalments through the year**, not at the end. The blueprint says the app "already knows the sale date, so it can tell you what is due and when, which is the difference between a calculator and something useful" (`docs/blueprint.md`, *Advance tax has a rhythm*).

This slice does three things and no more:

1. **Records a payment** a member has made (the day, the sum, optionally the challan's reference), because the instalments due cannot be worked out without knowing what is already paid.
2. **Works out, for a member and a tax year, what each instalment asks for**, from the Tax screen's own estimate, what was taken at source, and the payments.
3. **Shows it**: on the Tax screen as one card, and on the Calendar as the instalments still to pay.

It is **not** a way to pay. The app never takes a bank credential, never opens the income-tax portal, and moves no money. It is **not** a computation of the interest the Act charges on a shortfall (section 9, question 5). It is **not** a filing: the return is the person's.

## 2. The rule, as the engine must hold it

These are the rules a statute sets. Each belongs in `tax_rule` as dated rows (section 5) and none as a constant in code (CLAUDE.md, *Calculation*).

| What | The rule |
|---|---|
| **Who must pay** | A person whose tax for the year, after tax deducted or collected at source, is **₹10,000 or more**. |
| **Who need not** | A resident **senior citizen** (60 or over at any time in the year) with **no business or professional income**. The app knows no member's birth date today (section 9, question 4). |
| **The instalments** | By **15 June**, **15 September**, **15 December** and **15 March**: at least **15%**, **45%**, **75%** and **100%** of the year's tax, *cumulative*. |
| **Presumptive business income** (the simplified schemes) | One instalment, by **15 March**, of the whole. The app does not model these schemes (the Tax screen refuses business income that is not a typed net profit), so this is **not** modelled and is said to be. |
| **Capital gains and similar** | Not foreseeable, so tax on a gain is due in the instalment **on or after the day of the sale**, and no interest follows if it is paid by the instalments left in the year. |
| **What counts as paid** | A payment made **on or before an instalment's date** counts toward that instalment. A payment made after 15 March and by 31 March is still advance tax for the year, but meets no instalment on time. A payment made after 31 March is *self-assessment tax*, a different thing, and counts toward nothing here. |

The tax year is **1 April to 31 March**, in IST (CLAUDE.md, *Time*). The instalment dates are in the tax year **that ends in March**: for 2026-27, 15 June 2026 to 15 March 2027.

## 3. Whose it is

A payment is **a member's**, not the household's: each person has their own PAN, their own return, and their own challan. The household sees its members' payments only as far as the household may see that member's tax (section 9, question 2).

**Recommendation: the privacy of a member's tax inputs applies to their payments, unchanged.** `docs/design/ledger-income.md` section 8 and LI-I21: *a member's tax inputs are readable only by that member's login and by whoever typed them*. A payment of advance tax is a statement of a member's income by another name: a household that cannot read the income must not be able to read what was paid on it.

## 4. The function

A pure function in `src/domain/advance-tax.ts`, tests first, given today, reading nothing:

```
advanceTax({ taxYear, today, rules, estimate, atSource, payments }) → AdvanceTaxYear
```

- `taxYear` is `'2026-27'`.
- `rules` are the dated `tax_rule` rows of section 5 in force for that year (dates, cumulative percentages, the threshold).
- `estimate` is the Tax screen's own figure for the member and year, as `computeIncomeTax` returns it (`total`, or **a refusal, which this passes through and never turns into a figure**) together with the tax on capital gains by the day of each sale (section 9, question 3).
- `atSource` is the tax already deducted (the `tds` the typed income carries, ledger-income.md section 8).
- `payments` is the member's own, each with a day and a sum.

It returns, for the year: whether the threshold is met (`due`/`not-due`/`unknown`), and for each of the four instalments its **date**, the **cumulative target**, the **paid so far by that date**, the **shortfall** (never below zero), and whether it is **overdue** against `today`. It never returns a figure when the estimate is refused (AT-I2).

## 5. Where the rules live

The dates and the percentages are **rows**, not code, because a Budget can change either (CLAUDE.md, *Tax rules*; `docs/design/calendar.md` section 5 says the same of the dates).

`tax_rule` has a closed list of `kind`s, a `rate_pct`, and bands, but **no due date**. Recommended:

- Two new kinds, `advance_tax_instalment` and `advance_tax_threshold`, added by the migration with their own check.
- An instalment row carries `rate_pct` (the cumulative percentage) and two new nullable columns, `due_month` and `due_day`, which the shape constraint requires on that kind and forbids on every other.
- The threshold row carries `band_from_minor` (the ₹10,000 as paise) and nothing else.
- Four instalment rows and one threshold row are seeded with their authority, effective from the first year the engine covers, `effective_to` null.

The alternative, a table of its own, is worse: a second place a Budget day has to be remembered, which `tax_rule` exists to prevent.

## 6. Where a payment is recorded

A new table, `advance_tax_payment` (the blueprint names it, `docs/blueprint.md` line 240):

| Column | |
|---|---|
| `id`, `household_id` | as every table |
| `member_id` | whose payment it is |
| `tax_year` | `'2026-27'`; **derived from `paid_on` by the migration's own check**, not typed twice |
| `paid_on` | the day, a date in IST |
| `amount_minor` | integer paise, bigint, **positive** |
| `currency` | `'INR'`, checked: advance tax is paid in rupees |
| `challan_ref` | optional, short text, the challan's reference as the person types it; **never** a bank account number, **never** a credential |
| `note` | optional |
| `is_void`, `voided_at` | **void and re-enter** (CLAUDE.md, *Lifecycle*): a payment is not edited once a figure has relied on it, and is never deleted |
| `created_by`, `created_at` | as every table |

**The blueprint's `instalment` and `due_date` columns are not stored** (section 9, question 1). Which instalment a payment counts toward follows from the day it was paid and the rules in force, and a stored value is a second copy of a thing that can be worked out, which then disagrees with it the day a rule moves. Every payment is read against the rules of its year.

It carries **its audit trigger in the migration that creates it**, and RLS enabled with the privileges granted explicitly, with a pgTAP file that proves it denies (CLAUDE.md, *Data access and security*). Reads of this table are audited as the reads of the tables that carry personal detail are, and **the audit row is readable only by whoever can read the payment** (the exception already made for `credit_entry` and `income_entry`, LI-I22; extending it to this table is section 9, question 2).

## 7. What a person sees

**On the Tax screen,** a card under the income tax, for the year the screen shows and for the member whose return it is:

- *Advance tax 2026-27*: a short statement of whether any is due (*Tax after tax already deducted is ₹1,84,000, above the ₹10,000 from which advance tax is due.*), the four instalments as four rows (date, the share of the year's tax due by then, the paid so far, what is still to pay), and *Add a payment*.
- When the estimate is refused, the card says so, by the engine's own words, and shows no instalment figure. It never shows an estimate the Tax screen does not.
- When nothing is due, the card says *No advance tax is due: the tax after tax already deducted is under ₹10,000.*, and shows no instalment rows.
- No meaning is carried by colour alone: an instalment that is behind carries the *Check:* mark (`docs/design/icons.md` section 8), as an overdue event on the Calendar does.

**On the Calendar,** one event per instalment **still to be paid** for the viewer's own year: *Advance tax, instalment 3 (15 December)*, with the **shortfall** as its amount, in rupees. An instalment already covered by what was paid has no event (CAL-I1: the event is over when its source moves on, and here its source is the payments). An instalment before today with a shortfall is **overdue**, and stays so until a payment moves it, exactly as an unpaid premium does.

**On the Overview,** nothing in this slice (`Coming up` already reads the Calendar).

The screens are drawn **only when the owner has answered section 9**: the Tax screen's artboard has no advance-tax board, so the slice adds a board to `docs/design/vibrant-canvas.html` and a row to `docs/design/conformance.md` marked *planned* before any screen is built.

## 8. The slices

1. **8a. The design** (this document), for the owner's answers. Docs only.
2. **8b. The migration, for review (not applied).** `advance_tax_payment` with its audit trigger, RLS and grants; the two `tax_rule` kinds with their columns and seeded rows; `supabase/tests/advance_tax.test.sql` proving every denial. Run only in CI. Applied by the maintainer.
3. **8c. The domain, tests first.** `advanceTax` and its fixtures (section 10). No screen.
4. **8d. The repository and the payment's form.** `src/repo/advanceTax.ts` (no Supabase type past it); *Add a payment* on the Tax screen; a payment is voided, not edited.
5. **8e. The card on the Tax screen,** to its artboard.
6. **8f. The Calendar's source,** one more `SchemeSource`-like input in `calendarSources.ts`, and `useCalendar` reading the member's payments.

## 9. Questions for the owner

Each has a recommendation, and the recommendation is what will be built unless the answer is different.

1. **Which instalment a payment counts toward: stored or worked out?** The blueprint lists `instalment` and `due_date` on the payment. **Recommended: worked out** (section 6), from the day paid and the rules of the year. A payment between two dates counts toward the next one. Storing it would need the person to choose, and to be right.
2. **Whose payments are visible to whom?** **Recommended: as the member's tax inputs are (LI-I21)**: the member's own login, and whoever typed it. This extends the audit exception that `credit_entry` and `income_entry` already have (LI-I22: an audit row is readable only by whoever can read the row it records) to one more table, which CLAUDE.md's *Invariants* names as decided by the maintainer. **That needs your decision, and CLAUDE.md would be amended in the same commit.**
3. **Capital gains.** The Act's exception (section 2) is the part of advance tax that most needs the app. **Recommended:** the instalments for the *ordinary* income follow the percentages; the tax on **gains** is due in full at the first instalment **on or after each sale**, worked out by running the engine on the gains realised up to that date, so that netting across asset classes is the engine's own and none is reimplemented. It is the largest piece of 8c and can be built after the ordinary-income half, with the card saying *Gains are not included yet* until then.
4. **Senior citizens.** The exemption (section 2) needs a **date of birth**, which no member has. **Recommended: do not model it.** Say plainly, on the card, *Not due from a resident senior citizen with no business income*, and let the person judge. Adding a birth date is a larger decision about what the app knows of a member.
5. **Interest on a shortfall** (sections 234B and 234C). **Recommended: not computed.** The figure depends on the day-by-day payment pattern, on the rules for gains, and on rounding the Act specifies; a number shown with confidence and wrong is the failure this app is built not to commit. The card shows the shortfall and the date, and does not show interest.
6. **The first year.** The rules are seeded from the regime in force in 2026-27 only, as the engine's own are (build-plan, stage 5: *any year before 2025-26, which is not seeded*). **Recommended:** the card is drawn only for a year the engine has a rule for, and refused by name for any other, as the Tax screen is.
7. **A payment for a member who is not signed in.** An owner or partner records for another member only where they already may record that member's tax inputs. **Recommended: the same.**
8. **The challan's reference.** Optional, so a payment is useful without it. **Recommended: keep it, limited to 40 characters and shown to the same people as the payment,** because it is what the person looks for in the portal when the payment does not show.
9. **A done mark.** Left unbuilt by your 5 December decision, and this slice honours it: an instalment is covered by a payment recorded, not by a tick.

## 10. Fixtures, known answers first (section 8c)

Tests are written before the function, with these figures, in rupees, and checked by hand against the Act's own method before they are written:

- **Nothing due:** tax after source ₹9,999 → not due, no rows. ₹10,000 → due.
- **The rhythm:** a year's tax of ₹2,00,000, nothing paid → targets ₹30,000, ₹90,000, ₹1,50,000, ₹2,00,000 by 15 June, 15 September, 15 December and 15 March.
- **Cumulative, not per instalment:** ₹90,000 paid on 14 September → no shortfall for the first two, ₹60,000 to pay by 15 December.
- **A payment on the day counts for that day; the day after counts for the next.** 15 September against 16 September.
- **Overpaying an early instalment** covers a later one: ₹1,50,000 paid on 10 June leaves nothing to pay until 15 March.
- **A refusal passes through.** An estimate refused for a surcharge on gains gives no figure and no instalment rows, and says why (AT-I2).
- **Source tax first.** ₹2,00,000 tax and ₹50,000 deducted → ₹1,50,000 is the year's advance tax, and the targets are 15% of that.
- **A void payment counts for nothing.** A voided payment of ₹50,000 leaves the shortfall as if it had not been made.
- **The year ends on 31 March.** A payment on 1 April is the next year's and counts toward nothing in this one.

## 11. Invariants

**AT-I1 — Nothing is stored that can be worked out.** No instalment, no target and no shortfall is a column; each is derived from the payments and the rules, so a rule moved in `tax_rule` moves every year that it covers, and nothing disagrees with its source.

**AT-I2 — A refused estimate gives no instalment.** Where the engine refuses a year (`no-rule-for-year`, and the surcharge and rebate relief on gains), the card and the Calendar show no figure, and say why. An estimate short by a refused part is never turned into a plausible target.

**AT-I3 — A payment is a member's, and is readable only by them and by whoever typed it.** A test proves a household member who is neither cannot read it, and that the audit row is readable by no one else.

**AT-I4 — The dates and percentages are rows.** No instalment date, percentage or threshold is a constant in code; a test reads every instalment from `tax_rule` rows given to the function, and a test shows a rule with a different date moving the result.

**AT-I5 — The function is given today and reads nothing.** An instalment is overdue against the day it is given, in IST, as CAL-I2.

**AT-I6 — A payment is voided and re-entered, never edited or deleted.** The table grants no update on `amount_minor`, `paid_on` or `member_id` once recorded, and no delete to anyone.

**AT-I7 — The Calendar shows only the viewer's own instalments, and none already covered.** As CAL-I4 and CAL-I6, for this source.

**AT-I8 — Interest is not computed.** The card names the shortfall and the date and no interest figure (section 9, question 5), until the owner decides otherwise.

## 12. What this does not change

- The tax engine's figures: `computeIncomeTax` and the Tax screen's estimate are read and never altered.
- The household's other private data: nothing here widens what any member may read.
- The Calendar's rules: one source added, no new kind of event beyond a payment due, CAL-I1 to CAL-I6 held.

-- Family Finance Buddy — the day of the month a loan's instalment leaves (docs/design/calendar.md section 9, question 4; docs/build-plan.md step 8).
--
-- FOR REVIEW. Not applied. Shown before any screen is built on it (CLAUDE.md). It does not reach the live project until the maintainer runs `supabase db push` (merging does not), so nothing
-- that reads or writes the column is merged before then.
--
-- A loan has an instalment and a cadence and no day, so the Calendar could not say when it leaves. The owner decided (29 November 2026, question 4) that a loan gets an optional due day, in its
-- own slice. This is that column:
--   liability.due_day   the day of the month the instalment leaves, 1 to 31; null where nobody has said. In a month with fewer days the Calendar uses the last day. Only a monthly loan has events;
--                       a quarterly, half-yearly or yearly loan would also need the month, which is not recorded and is not guessed (CAL-I3).
--
-- A day is an integer from 1 to 31 and nothing else: the check is the shape, not a rule. Which months it falls in, and the clamp in a short month, are the calendar's (src/domain/calendar.ts).
--
-- What it does not change: row-level security on liability (the column is in the row the existing policies already cover, so who reads and who writes it is who reads and who writes the loan), its
-- grants (table-wide select, insert and update), and its audit trigger (the column is in the row the trigger records). No table is added, so no trigger is owed.
--
-- The export: the column is left out of the Liabilities sheet for now (`src/domain/export/entities.ts`, `leftOut`), so a backup comes back without it. Whether it should travel is the owner's to decide.

alter table public.liability
  add column due_day smallint;

alter table public.liability
  add constraint liability_due_day_range
    check (due_day is null or due_day between 1 and 31);

comment on column public.liability.due_day is
  'The day of the month the instalment leaves, 1 to 31; in a month with fewer days, the last day. Null where nobody has said. Read by the Calendar for a monthly loan only.';

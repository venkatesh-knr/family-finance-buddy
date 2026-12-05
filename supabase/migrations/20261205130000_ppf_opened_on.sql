-- Family Finance Buddy — the day a PPF account was opened (docs/design/calendar.md section 9, question 7 and slice 6; docs/decisions.md, 5 December 2026).
--
-- FOR REVIEW. Not applied. Shown before any screen is built on it (CLAUDE.md). It does not reach the live project until the maintainer runs `supabase db push` (merging does not), so nothing that
-- reads or writes the column is merged before then.
--
-- A PPF account matures on 31 March of the fifteenth financial year after the one it opened in (`src/domain/ppf.ts`, `ppfMaturity`). `ppf_account.opening_date` is not that day: it is the date the
-- opening *balance* is as at, which may be a 31 March credit and not the day the account opened. So the owner decided (5 December 2026) that the opening day is an input of its own:
--   ppf_account.opened_on   the day the account was opened; optional, null where nobody has said, in which case the account has no maturity on the Calendar (CAL-I3).
--
-- The shape the database holds to: the account was opened no later than the day its balance is as at, since a balance cannot be as at a day before there was an account. Nothing else: when it matures
-- is the domain's, and no rule about it is in a policy or a check.
--
-- What it does not change: row-level security on ppf_account (the column is in the row the existing policies already cover, so it is read and written by whoever reads and writes the account), its grants,
-- and its audit trigger (the column is in the row the trigger records). No table is added, so no trigger is owed.
--
-- The export: the column is left out of the PPF accounts sheet for now (`src/domain/export/entities.ts`, `leftOut`), since a template upload writes the sheet from a fixed list of columns and a backup would
-- come back without it. Whether it should travel is the owner's to decide.

alter table public.ppf_account
  add column opened_on date;

alter table public.ppf_account
  add constraint ppf_account_opened_on_not_after_opening_date
    check (opened_on is null or opened_on <= opening_date);

comment on column public.ppf_account.opened_on is
  'The day the account was opened; null where nobody has said. The Calendar works the maturity from it: 31 March of the fifteenth financial year after the one it opened in. Not opening_date, which is the day the opening balance is as at.';

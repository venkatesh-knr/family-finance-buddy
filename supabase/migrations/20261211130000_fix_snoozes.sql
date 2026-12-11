-- Family Finance Buddy — what a person has put off on the To fix list (docs/roadmap.md slice 4.8; the OverviewDailyUse board, phone 3).
--
-- FOR REVIEW. Not applied to the live database. CI's policy suite applies it to a fresh database and runs supabase/tests/fix_snoozes.test.sql.
--
-- One column on the person's own account row: `fix_snoozes`, a JSON object of item key to the time it is put off until, e.g.
--   {"old-price:3fa1c2d4": "2026-12-18T06:00:00.000Z"}
-- It is per person (what I put off is not what you put off) and is a preference about what to look at, never about what is true: nothing is hidden from
-- anyone and no figure depends on it. A snooze that has passed is ignored by the app, and the app prunes the passed ones when it writes.
--
-- ── access ───────────────────────────────────────────────────
--
-- `user_account` already has a policy that lets a person read and update their own row and nobody else's, and an audit trigger. This adds the column and
-- one more column to the update grant (the grant is by column, so nothing else on the row becomes editable). No new policy and no new table.
--
-- ── what the column refuses ──────────────────────────────────
--
--   anything that is not a JSON object (an array, a string, null); an object larger than 8 000 characters, so a bad client cannot use the row as storage.

alter table public.user_account
  add column fix_snoozes jsonb not null default '{}'::jsonb;

alter table public.user_account
  add constraint user_account_fix_snoozes_shape
  check (jsonb_typeof(fix_snoozes) = 'object' and length(fix_snoozes::text) <= 8000);

comment on column public.user_account.fix_snoozes is
  'Item key to the time (ISO 8601, UTC) a To fix item is put off until, for this person only. A preference about what to look at, not an access control (roadmap slice 4.8).';

-- Explicit, as every migration does: the existing row policy still decides whose row. Column grants add to the existing ones.
alter table public.user_account enable row level security;
grant update (fix_snoozes) on table public.user_account to authenticated;

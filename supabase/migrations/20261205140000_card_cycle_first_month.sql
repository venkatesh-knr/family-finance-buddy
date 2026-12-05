-- Family Finance Buddy — a card switched to its statement date always starts the month after its last month-end close (docs/design/card-cycles.md section 12, question 11; docs/decisions.md, 5 December 2026).
--
-- FOR REVIEW. Not applied. Shown before the test beside it changes (CLAUDE.md). It does not reach the live project until the maintainer runs `supabase db push` (merging does not).
--
-- The guard of 20261127120000 let a caller ask for a first month on the statement date *later* than the month after the card's latest month-end due, leaving the months between at month end. No screen asks for
-- one, and the owner decided (5 December 2026, question 11) to drop it: the first month is always the month after the last close, so a path nobody can reach, and nobody tests, is not left in the database.
--
-- What changes: on a switch to the statement date, `cycle_from` is the month after the card's latest month-end due, or null for a card with none, and a different month is refused, earlier or later. Nothing else
-- in the guard changes: a new card has no first month, switching back is refused once a due is in use, and `cycle_from` is not edited on a card that stays on its statement date. No table is added and no policy,
-- grant or trigger changes: the trigger of 20261127120000 calls this function by name.

create or replace function app.account_cycle_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_last_close date;
  v_minimum date;
begin
  if tg_op = 'INSERT' then
    if new.cycle_from is not null then
      raise exception 'A new card has no month closed before it, so it has no first month on its statement date.' using errcode = '23514';
    end if;
    return new;
  end if;

  if new.cycle_ends = 'statement' and old.cycle_ends = 'month_end' then
    -- Switched to the statement date: from the month after the card's latest month-end due, and no other month.
    select max(b.as_at) into v_last_close
      from public.account_balance b
     where b.account_id = new.id
       and b.as_at = (date_trunc('month', b.as_at) + interval '1 month - 1 day')::date;
    v_minimum := case when v_last_close is null then null else (date_trunc('month', v_last_close) + interval '1 month')::date end;
    if new.cycle_from is null then
      new.cycle_from := v_minimum;
    elsif new.cycle_from is distinct from v_minimum then
      if v_minimum is null then
        raise exception 'This card has no month closed at month end, so it starts on its statement date in every month and has no first month to choose.' using errcode = '23514';
      end if;
      raise exception 'The months up to % were closed at month end and stay as they were, so the statement date starts from % and no other month.',
        to_char(v_last_close, 'FMMonth YYYY'), to_char(v_minimum, 'FMMonth YYYY') using errcode = '23514';
    end if;
  elsif new.cycle_ends = 'month_end' and old.cycle_ends = 'statement' then
    -- Switched back: only while no due under the statement date is in use.
    if exists (
      select 1 from public.account_balance b
       where b.account_id = new.id and (old.cycle_from is null or b.as_at >= old.cycle_from)
    ) then
      raise exception 'This card has dues recorded on its statement date, so it cannot go back to month end: months already closed would change.' using errcode = '23514';
    end if;
    new.cycle_from := null;
  elsif new.cycle_from is distinct from old.cycle_from then
    raise exception 'The first month on the statement date is set when the card is switched and does not change after.' using errcode = '23514';
  end if;
  return new;
end;
$fn$;

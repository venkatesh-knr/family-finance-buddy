-- famfinast — the holdings export is recorded (docs/design/investments.md, part A, IV-I6 and IV-I7).
--
-- One function and no table. A member downloads their own holdings as a file, which the browser makes; this writes the audit row that says so, and the
-- app makes no file unless it succeeds.
--
-- The second named security-definer function allowed to insert into audit_log (CLAUDE.md), after app.record_recovery_event. It takes no figure and no
-- name: the household, and counts of rows by kind. The member and the actor come from the session and cannot be passed in.
--
-- The row is `personal` and carries the caller's member_id, so audit_log_select_by_role already shows it to that member and to nobody else. No policy
-- is added or changed.

create function public.record_holdings_export(target_household_id uuid, stocks integer, mutual_funds integer, etfs integer)
returns void
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_member uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in.' using errcode = '42501';
  end if;
  if not app.has_second_factor() then
    raise exception 'Exporting holdings needs an authenticator code in this session, not only a password.' using errcode = '42501';
  end if;

  v_member := app.current_member_id(target_household_id);
  if v_member is null then
    raise exception 'Not a member of this household.' using errcode = '42501';
  end if;

  if stocks is null or mutual_funds is null or etfs is null
     or least(stocks, mutual_funds, etfs) < 0 or greatest(stocks, mutual_funds, etfs) > 100000 then
    raise exception 'Those are not counts of holdings.' using errcode = '22023';
  end if;

  insert into public.audit_log (household_id, actor, entity, entity_id, action, after, member_id, visibility)
  values (target_household_id, auth.uid(), 'holdings_export', v_member, 'read',
          jsonb_build_object('event', 'holdings_exported', 'stocks', stocks, 'mutual_funds', mutual_funds, 'etfs', etfs),
          v_member, 'personal');
end;
$fn$;

comment on function public.record_holdings_export(uuid, integer, integer, integer) is
  'Records that the caller downloaded their own holdings as a file: counts by kind, no figure and no name. Needs the second factor. The row is personal, read by that member only.';

revoke all on function public.record_holdings_export(uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.record_holdings_export(uuid, integer, integer, integer) to authenticated;

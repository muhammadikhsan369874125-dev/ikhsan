-- Add a dedicated read-only viewer role for the shared staff account.
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role = any (array['admin','staff','store_manager','viewer']::text[]));

-- Allow the viewer account to authenticate with its six-digit PIN.
create or replace function public.check_pin_login(p_username text, p_pin text)
returns table(user_id uuid, email text, pin_ok boolean, locked boolean)
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user uuid;
  v_email text;
  v_hash text;
  v_failed integer;
  v_locked timestamptz;
begin
  select p.id, u.email, c.pin_hash, c.failed_attempts, c.locked_until
    into v_user, v_email, v_hash, v_failed, v_locked
  from public.profiles as p
  join auth.users as u on u.id = p.id
  join public.login_credentials as c on c.user_id = p.id
  where lower(p.username) = lower(trim(p_username))
    and p.role in ('admin', 'staff', 'store_manager', 'viewer')
    and p.approval_status = 'approved';

  if v_user is null then
    return query select null::uuid, null::text, false, false;
    return;
  end if;

  if v_locked is not null and v_locked > now() then
    return query select v_user, v_email, false, true;
    return;
  end if;

  if v_hash = extensions.crypt(p_pin, v_hash) then
    update public.login_credentials as lc
      set failed_attempts = 0, locked_until = null, updated_at = now()
      where lc.user_id = v_user;
    return query select v_user, v_email, true, false;
    return;
  end if;

  update public.login_credentials as lc
    set failed_attempts = case when v_failed + 1 >= 5 then 0 else v_failed + 1 end,
        locked_until = case when v_failed + 1 >= 5 then now() + interval '15 minutes' else null end,
        updated_at = now()
    where lc.user_id = v_user;

  return query select v_user, v_email, false, (v_failed + 1 >= 5);
  return;
end;
$function$;

-- Read-only accounts must not be able to change their own PIN, even via direct RPC.
create or replace function public.change_own_pin(p_current_pin text, p_new_pin text)
returns json
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_user_id uuid;
  v_hash text;
begin
  v_user_id := auth.uid();
  if v_user_id is null then
    raise exception 'not_authenticated';
  end if;

  if exists (
    select 1 from public.profiles
    where id = v_user_id and role = 'viewer'
  ) then
    raise exception 'pin_change_not_allowed';
  end if;

  if p_current_pin !~ '^[0-9]{6}$' or p_new_pin !~ '^[0-9]{6}$' then
    raise exception 'pin_must_be_6_digits';
  end if;

  if p_current_pin = p_new_pin then
    raise exception 'new_pin_must_be_different';
  end if;

  select pin_hash into v_hash
  from public.login_credentials
  where user_id = v_user_id
  for update;

  if v_hash is null then
    raise exception 'pin_not_configured';
  end if;

  if v_hash <> extensions.crypt(p_current_pin, v_hash) then
    raise exception 'current_pin_incorrect';
  end if;

  update public.login_credentials
    set pin_hash = extensions.crypt(p_new_pin, extensions.gen_salt('bf', 12)),
        failed_attempts = 0, locked_until = null, updated_at = now()
    where user_id = v_user_id;

  return json_build_object('success', true, 'message', 'PIN berhasil diperbarui');
end;
$function$;

-- Staff can record handling; viewers are strictly read-only.
drop policy if exists "Staff insert own handling" on public.handling_records;
create policy "Staff insert own handling"
on public.handling_records
for insert
to authenticated
with check (
  handled_by = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.role in ('staff', 'store_manager')
  )
);
